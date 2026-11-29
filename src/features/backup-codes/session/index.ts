import { useCallback, useSyncExternalStore, type SetStateAction } from 'react'
import type { Account, SheetState } from '../types'
import type { ExportRequest } from '../backup/backup.worker'
import { passwordKey } from '../backup/crypto'
import { fromBase64, toBase64 } from './encoding'
import { legacySheetKey, readLegacySheet, removeLegacySheet } from './legacy'
import { forgetBrowserSession, forgetUnlock, rememberUnlock, resumeUnlock } from './remember'
import { decryptSheet, encryptSheet, sheetKey } from './vault'

function emptySheet(): SheetState {
  return { accounts: [], draft: { service: '', identifier: '', text: '', editingId: null } }
}

function sameAccountContent(account: Account, other: Account) {
  if (account === other) return true
  if (account.id !== other.id || account.service !== other.service || account.identifier !== other.identifier ||
    account.website !== other.website) return false
  if (account.format === 'single' || other.format === 'single') {
    return account.format === 'single' && other.format === 'single' &&
      account.value === other.value && account.label === other.label
  }
  return account.codes.length === other.codes.length && account.codes.every((code, i) => code === other.codes[i])
}

// Keep a draft or account together. Mixing fields from concurrent edits could
// associate one account's codes with another service.
function mergeChanges(base: SheetState, local: SheetState, remote: SheetState): SheetState {
  if (base === remote) return local
  const before = new Map(base.accounts.map(account => [account.id, account]))
  const after = new Map(local.accounts.map(account => [account.id, account]))
  const remoteIds = new Set(remote.accounts.map(account => account.id))
  const accounts = remote.accounts.flatMap(account => {
    const next = after.get(account.id)
    const previous = before.get(account.id)
    if (next && previous !== next) {
      // An icon can arrive while another tab is editing the same account.
      if (previous && sameAccountContent(previous, next)) {
        return [account.website === next.website && next.favicon ? { ...account, favicon: next.favicon } : account]
      }
      if (account.website && account.website === next.website && account.favicon && !next.favicon) {
        return [{ ...next, favicon: account.favicon }]
      }
      return [next]
    }
    return !next && before.has(account.id) ? [] : [account]
  })
  const added = local.accounts.filter(account => !before.has(account.id))
  for (const account of added) {
    if (!remoteIds.has(account.id)) accounts.push(account)
  }
  const originalOrder = base.accounts.filter(account => after.has(account.id)).concat(added)
  if (local.accounts.some((account, index) => account.id !== originalOrder[index].id)) {
    // Apply the local reorder to the merged records. Keep accounts added by another tab at the end.
    const positions = new Map(local.accounts.map((account, index) => [account.id, index]))
    const last = positions.size
    accounts.sort((a, b) => (positions.get(a.id) ?? last) - (positions.get(b.id) ?? last))
  }
  return { accounts, draft: base.draft === local.draft ? remote.draft : local.draft }
}

type Status = 'loading' | 'create' | 'migrate' | 'unlock' | 'open' | 'temporary'
type SheetKey = { key: CryptoKey; salt: string }
export type GateError = 'unlockFailed' | 'rememberFailed' | 'legacyFailed' | 'saveFailed'

let snapshot = {
  state: emptySheet(), sheetRevision: 0, generation: 0,
  status: 'loading' as Status, storageAvailable: true, saving: false,
}
let active: (SheetKey & { saved?: { record: string; state: SheetState } }) | undefined
let pendingBase: SheetState | 'replace' | undefined
let lockedSalt: string | null = null
let revision = 0
let started = false
let channel: BroadcastChannel | undefined
const listeners = new Set<() => void>()

function publish(changes: Partial<typeof snapshot>) {
  let sheetRevision = snapshot.sheetRevision
  if (changes.state) {
    const before = snapshot.state.accounts
    const after = changes.state.accounts
    if (before.length !== after.length || !before.every((account, i) => sameAccountContent(account, after[i]))) sheetRevision++
  }
  const storageAvailable = changes.storageAvailable ?? snapshot.storageAvailable
  snapshot = { ...snapshot, ...changes, sheetRevision, saving: pendingBase !== undefined && storageAvailable }
  for (const listener of listeners) listener()
}

function gate(status: Status, salt: string | null = null, temporaryKey?: SheetKey) {
  lockedSalt = salt
  ++revision
  active = temporaryKey
  pendingBase = undefined
  forgetUnlock()
  publish({ state: emptySheet(), generation: snapshot.generation + 1, status, storageAvailable: status !== 'temporary' })
}

function storedStatus(record: string | null): Status {
  if (record !== null) return 'unlock'
  return localStorage.getItem(legacySheetKey) !== null ? 'migrate' : 'create'
}

function saltOf(record: string) {
  return record.split('.', 1)[0]
}

function showStoredGate(record: string | null) {
  gate(storedStatus(record), record === null ? null : saltOf(record))
}

function openSheet(key: CryptoKey, salt: string, record: string, state: SheetState) {
  active = { key, salt, saved: { record, state } }
  publish({ status: 'open', state, storageAvailable: true })
}

async function start() {
  if (!crypto.subtle) { gate('temporary'); return }
  try {
    // The old version writes under this lock too. Migration must see its last committed edit.
    await navigator.locks.request(legacySheetKey, async () => {
      if (snapshot.status !== 'loading') return
      const record = localStorage.getItem(sheetKey)
      if (record !== null) {
        const salt = saltOf(record)
        const key = await resumeUnlock(salt)
        if (key) {
          try {
            const state = await decryptSheet(key, record.slice(salt.length + 1))
            if (record === localStorage.getItem(sheetKey)) {
              if (localStorage.getItem(legacySheetKey) !== null) removeLegacySheet()
              openSheet(key, salt, record, state)
              return
            }
          } catch { /* Ask for the passphrase if the ticket or record is damaged. */ }
        }
      }
      showStoredGate(localStorage.getItem(sheetKey))
    })
  } catch { gate('temporary') }
}

async function openSession(generation: number, passphrase: string, remember: boolean, imported?: SheetState): Promise<GateError | undefined> {
  if (generation !== snapshot.generation) return
  const { status } = snapshot
  try {
    if (status === 'temporary') {
      if (crypto.subtle && (!active || imported)) {
        if (!passphrase) return 'saveFailed'
        const salt = crypto.getRandomValues(new Uint8Array(16))
        const key = await passwordKey(passphrase, salt)
        if (generation !== snapshot.generation) return
        active = { key, salt: toBase64(salt) }
      }
      publish({ status: 'open', state: imported ?? emptySheet() })
      return
    }
    return await navigator.locks.request(legacySheetKey, async () => {
      const original = localStorage.getItem(sheetKey)
      const mode = storedStatus(original)
      if (generation !== snapshot.generation || status !== mode || (original !== null && lockedSalt !== saltOf(original))) {
        refresh()
        return
      }
      const writingSheet = original === null || imported !== undefined
      const salt = writingSheet ? toBase64(crypto.getRandomValues(new Uint8Array(16))) : saltOf(original)
      const legacy = mode === 'migrate' ? localStorage.getItem(legacySheetKey) : null
      let state = imported ?? emptySheet()
      if (legacy !== null && !imported) {
        try { state = await readLegacySheet(legacy) } catch { return 'legacyFailed' }
      }
      let key: CryptoKey
      try {
        key = await passwordKey(passphrase, fromBase64(salt), remember)
        if (!writingSheet) state = await decryptSheet(key, original.slice(salt.length + 1))
      } catch { return writingSheet ? 'saveFailed' : 'unlockFailed' }
      const record = writingSheet ? salt + '.' + await encryptSheet(key, state) : original
      if (remember) {
        const previousSalt = imported && original !== null ? saltOf(original) : undefined
        try { key = await rememberUnlock(key, salt, previousSalt) } catch { return 'rememberFailed' }
      } else {
        forgetUnlock()
      }
      if (generation !== snapshot.generation || original !== localStorage.getItem(sheetKey) ||
        (legacy !== null && legacy !== localStorage.getItem(legacySheetKey))) {
        forgetUnlock()
        refresh()
        return
      }
      if (writingSheet) {
        try { localStorage.setItem(sheetKey, record) } catch {
          forgetUnlock()
          if (imported || legacy !== null) return 'saveFailed'
          gate('temporary', null, { key, salt })
          return
        }
      }
      if (original === null || localStorage.getItem(legacySheetKey) !== null) removeLegacySheet()
      openSheet(key, salt, record, state)
    })
  } catch { return 'saveFailed' }
}

async function synchronize() {
  const version = ++revision
  try {
    await navigator.locks.request(legacySheetKey, async () => {
      if (version !== revision || !active?.saved) return
      const record = localStorage.getItem(sheetKey)
      if (record === null || saltOf(record) !== active.salt) {
        showStoredGate(record)
        return
      }
      const { key, salt } = active
      let remote = active.saved.state
      if (active.saved.record !== record) {
        try { remote = await decryptSheet(key, record.slice(salt.length + 1)) }
        catch {
          if (version === revision) showStoredGate(record)
          return
        }
      }
      if (version !== revision) return
      const base = pendingBase
      const state = base === 'replace' ? snapshot.state : base ? mergeChanges(base, snapshot.state, remote) : remote
      const next = base ? salt + '.' + await encryptSheet(key, state) : record
      if (version !== revision) return
      if (record !== localStorage.getItem(sheetKey)) { refresh(); return }
      if (next !== record) localStorage.setItem(sheetKey, next)
      pendingBase = undefined
      openSheet(key, salt, next, state)
    })
  } catch {
    if (version !== revision) return
    publish({ storageAvailable: false })
  }
}

function updateSheet(update: SetStateAction<SheetState>) {
  if (snapshot.status !== 'open') return
  const previous = snapshot.state
  const state = typeof update === 'function' ? update(previous) : update
  if (state === previous) return
  if (active?.saved) {
    if (typeof update === 'function') pendingBase ??= previous
    else pendingBase = 'replace'
  }
  publish({ state })
  if (active?.saved) void synchronize()
}

function refresh() {
  if (snapshot.status === 'loading') return
  try {
    const record = localStorage.getItem(sheetKey)
    if (active?.saved && (record === null || active.salt !== saltOf(record))) showStoredGate(record)
    else if (active?.saved && snapshot.storageAvailable) void synchronize()
    else if (snapshot.status !== 'open' && snapshot.status !== 'temporary') {
      const status = storedStatus(record)
      const salt = record === null ? null : saltOf(record)
      if (snapshot.status !== status || salt !== lockedSalt) gate(status, salt)
    }
  } catch {
    if (snapshot.status === 'open') publish({ storageAvailable: false })
    else gate('temporary')
  }
}

function clearSession() {
  if (snapshot.status === 'open' && !active?.saved) { gate('temporary'); return }
  const salt = active?.salt ?? lockedSalt
  try {
    const record = localStorage.getItem(sheetKey)
    if ((record === null ? null : saltOf(record)) !== salt) { refresh(); return }
    localStorage.removeItem(sheetKey)
    removeLegacySheet()
    forgetBrowserSession()
    gate('create')
    if (salt !== null) channel?.postMessage({ cleared: salt })
  } catch {
    if (salt !== null) channel?.postMessage({ requestClear: salt })
    gate('temporary')
  }
}

function lockSession() {
  if (active && !snapshot.saving && snapshot.storageAvailable) gate('unlock', active.salt)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!started) {
    started = true
    window.addEventListener('storage', event => {
      if (event.key === sheetKey || event.key === legacySheetKey || event.key === null) refresh()
    })
    window.addEventListener('pageshow', event => {
      if (event.persisted && active && snapshot.storageAvailable && !snapshot.saving) {
        ++revision
        active = undefined
        publish({ state: emptySheet(), generation: snapshot.generation + 1, status: 'loading' })
        void start()
      } else refresh()
    })
    try {
      channel = new BroadcastChannel(sheetKey)
      channel.onmessage = ({ data }) => {
        if (!active?.saved) return
        if (data?.requestClear === active.salt && snapshot.storageAvailable) clearSession()
        else if (data?.cleared === active.salt) {
          try { showStoredGate(localStorage.getItem(sheetKey)) } catch { gate('temporary') }
        }
      }
    } catch { /* Other tabs also receive storage events. */ }
    void start()
  }
  return () => { listeners.delete(listener) }
}

const getSnapshot = () => snapshot

export function useSheetSession() {
  const session = useSyncExternalStore(subscribe, getSnapshot)
  const { generation } = session
  const setState = useCallback((update: SetStateAction<SheetState>) => {
    if (generation === snapshot.generation) updateSheet(update)
  }, [generation])
  const unlock = useCallback((passphrase: string, remember: boolean, imported?: SheetState) =>
    openSession(generation, passphrase, remember, imported), [generation])
  function prepareExport(): ExportRequest | undefined {
    if (!active || snapshot.status !== 'open' || generation !== snapshot.generation) return
    return { action: 'export', state: snapshot.state, key: active.key, salt: fromBase64(active.salt) }
  }
  return { ...session, setState, clearSession, lockSession, unlock, prepareExport, canEncrypt: Boolean(active) }
}
