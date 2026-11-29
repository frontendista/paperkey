import { useCallback, useSyncExternalStore, type SetStateAction } from 'react'
import type { Account, SheetState } from '../types'
import {
  clearKey, createToken, decryptSheet, deriveKey, encryptSheet, forgetToken,
  randomShare, readToken, shareKey, sheetKey,
} from './vault'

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

let generation: string | null = null
let snapshot = {
  state: emptySheet(),
  sheetRevision: 0,
  ready: false,
  storageAvailable: false,
  saving: false,
  generation: null as string | null,
}
let started = false
let revision = 0
let pendingBase: SheetState | 'replace' | undefined
let cachedKey: { token: string; localShare: string; key: CryptoKey } | undefined
let cachedSheet: { record: string | null; state: SheetState } | undefined
let channel: BroadcastChannel | undefined
const listeners = new Set<() => void>()

function sameAccounts(previous: Account[], next: Account[]) {
  return previous === next || (previous.length === next.length && previous.every((account, index) => sameAccountContent(account, next[index])))
}

function publish(state: SheetState, storageAvailable: boolean) {
  const sheetRevision = sameAccounts(snapshot.state.accounts, state.accounts) ? snapshot.sheetRevision : snapshot.sheetRevision + 1
  snapshot = { state, sheetRevision, storageAvailable, saving: pendingBase !== undefined, ready: true, generation }
  for (const listener of listeners) listener()
}

function discardPending() {
  pendingBase = undefined
  cachedSheet = undefined
  cachedKey = undefined
}

function readGeneration() {
  const current = localStorage.getItem(clearKey)
  if (current === generation) return
  generation = current
  discardPending()
  if (snapshot.ready) publish(emptySheet(), snapshot.storageAvailable)
}

async function synchronize() {
  const version = ++revision
  try {
    await navigator.locks.request(sheetKey, async () => {
      if (version !== revision) return
      readGeneration()
      let record = localStorage.getItem(sheetKey)
      let token = readToken()
      let localShare = localStorage.getItem(shareKey)
      if (cachedKey && (cachedKey.token !== token || cachedKey.localShare !== localShare)) {
        discardPending()
        publish(emptySheet(), true)
      }
      if ((!token || !localShare) && record !== null) {
        localStorage.removeItem(sheetKey)
        record = null
      }
      if (!token && localShare) {
        localStorage.removeItem(shareKey)
        localShare = null
      }
      if (!snapshot.ready || pendingBase) {
        token ??= createToken()
        if (!localShare) {
          localShare = randomShare()
          localStorage.setItem(shareKey, localShare)
        }
      }
      if (token && localShare && !cachedKey) {
        const key = await deriveKey(token, localShare)
        if (version !== revision) return
        cachedKey = { token, localShare, key }
        cachedSheet = undefined
      }

      let remote = cachedSheet?.record === record ? cachedSheet.state : emptySheet()
      if (cachedKey && record !== null && cachedSheet?.record !== record) {
        try {
          remote = await decryptSheet(cachedKey.key, record)
        } catch {
          remote = emptySheet()
        }
      }
      if (version !== revision) return
      let state = remote
      if (pendingBase === 'replace') state = snapshot.state
      else if (pendingBase) state = mergeChanges(pendingBase, snapshot.state, remote)
      const nextRecord = pendingBase && cachedKey ? await encryptSheet(cachedKey.key, state) : record
      if (version !== revision) return
      // Clear invalidates pending encryption synchronously, including in other tabs.
      if (generation !== localStorage.getItem(clearKey) || token !== readToken() ||
        localShare !== localStorage.getItem(shareKey)) {
        void synchronize()
        return
      }
      if (nextRecord !== null && nextRecord !== record) localStorage.setItem(sheetKey, nextRecord)
      cachedSheet = { record: nextRecord, state }
      pendingBase = undefined
      publish(state, true)
    })
  } catch {
    if (version !== revision) return
    discardPending()
    publish(snapshot.state, false)
  }
}

function updateSheet(update: SetStateAction<SheetState>) {
  if (!snapshot.ready) return
  const previous = snapshot.state
  const next = typeof update === 'function' ? update(previous) : update
  if (next === previous) return
  if (snapshot.storageAvailable) {
    if (typeof update === 'function') pendingBase ??= previous
    else pendingBase = 'replace'
  }
  publish(next, snapshot.storageAvailable)
  if (snapshot.storageAvailable) void synchronize()
}

function eraseSession(id: string, notifyPeers: boolean) {
  ++revision
  discardPending()
  let available = snapshot.storageAvailable
  let markerSaved = false
  generation = id
  try {
    localStorage.removeItem(sheetKey)
    localStorage.removeItem(shareKey)
  } catch {
    available = false
  }
  try {
    // This public marker is the only sheet entry left after clearing.
    localStorage.setItem(clearKey, generation)
    markerSaved = true
  } catch {
    available = false
  }
  try {
    forgetToken()
  } catch {
    available = false
  }
  publish(emptySheet(), available)
  if (notifyPeers) channel?.postMessage({ id, needsStorage: !markerSaved })
}

function clearSession() {
  eraseSession(randomShare(), true)
}

function onExternalChange() {
  if (snapshot.storageAvailable || !snapshot.ready) void synchronize()
}

function onExternalClear(id: string | null) {
  if (snapshot.ready && !snapshot.storageAvailable) {
    if (generation === id) return
    generation = id
    publish(emptySheet(), false)
    return
  }
  try {
    readGeneration()
  } catch {
    discardPending()
    publish(emptySheet(), false)
    ++revision
    return
  }
  void synchronize()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!started) {
    started = true
    window.addEventListener('storage', event => {
      if (event.key === clearKey || event.key === null) onExternalClear(event.newValue)
      else if (event.key === sheetKey) onExternalChange()
    })
    window.addEventListener('pageshow', onExternalChange)
    try {
      channel = new BroadcastChannel(sheetKey)
      channel.onmessage = ({ data }) => {
        if (typeof data?.id !== 'string') return
        if (data.needsStorage && snapshot.storageAvailable && generation !== data.id) {
          eraseSession(data.id, false)
        } else {
          onExternalClear(data.id)
        }
      }
    } catch {
      // Storage events also deliver clears when BroadcastChannel is unavailable.
    }
    void synchronize()
  }
  return () => { listeners.delete(listener) }
}

const getSnapshot = () => snapshot

export function useSheetSession() {
  const session = useSyncExternalStore(subscribe, getSnapshot)
  const openedGeneration = session.generation
  const setState = useCallback((update: SetStateAction<SheetState>) => {
    // An async import started before a clear can still hold the old setter.
    if (openedGeneration === generation) updateSheet(update)
  }, [openedGeneration])
  return { ...session, setState, clearSession }
}
