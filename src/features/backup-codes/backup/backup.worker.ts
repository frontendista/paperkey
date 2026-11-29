import { isSingleLine, type Account, type Draft, type SheetState } from '../types'
import { customFaviconHost, isCustomFavicon, normalizeStoredFavicon } from '../custom-favicon'

export type BackupRequest =
  | { action: 'export'; passphrase: string; state: SheetState }
  | { action: 'restore'; passphrase: string; file: File }

export type BackupError = 'backupInvalid' | 'backupUnsupported' | 'backupLocked' | 'backupTooLarge' | 'backupFailed'
export type BackupResult =
  | { action: 'export'; file: Blob }
  | { action: 'restore'; state: SheetState }
  | { action: 'error'; error: BackupError }

const encoder = new TextEncoder()
const magic = encoder.encode('PKEY')
const version = 1
// The three IDs select gzip, PBKDF2-HMAC-SHA-256, and AES-256-GCM with a 128-bit tag.
const algorithms = [1, 1, 1]
const iterations = 600_000
const headerSize = 40
const saltOffset = 12
const ivOffset = 28
const maxPayloadSize = 16 * 1024 * 1024
const maxFileSize = maxPayloadSize + 1024 * 1024

class BackupFailure extends Error {
  constructor(readonly code: BackupError) { super(code) }
}

function newHeader() {
  const header = new Uint8Array(headerSize)
  header.set(magic)
  header[4] = version
  header.set(algorithms, 5)
  new DataView(header.buffer).setUint32(8, iterations)
  crypto.getRandomValues(header.subarray(saltOffset, ivOffset))
  crypto.getRandomValues(header.subarray(ivOffset))
  return header
}

async function cipher(passphrase: string, header: Uint8Array<ArrayBuffer>, usage: 'encrypt' | 'decrypt') {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', iterations: new DataView(header.buffer, header.byteOffset).getUint32(8),
    salt: header.subarray(saltOffset, ivOffset),
  }, material, { name: 'AES-GCM', length: 256 }, false, [usage])
  const params = { name: 'AES-GCM', iv: header.subarray(ivOffset), additionalData: header, tagLength: 128 }
  return { key, params }
}

async function exportBackup(state: SheetState, passphrase: string) {
  const payload = new Blob([JSON.stringify(state)])
  if (payload.size > maxPayloadSize) throw new BackupFailure('backupTooLarge')
  const compressed = await new Response(payload.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  const header = newHeader()
  const { key, params } = await cipher(passphrase, header, 'encrypt')
  const ciphertext = await crypto.subtle.encrypt(params, key, compressed)
  return new Blob([header, ciphertext], { type: 'application/octet-stream' })
}

function isAccount(value: unknown): value is Account {
  if (!value || typeof value !== 'object') return false
  const account = value as Record<string, unknown>
  const validContent = account.format === 'single'
    ? isSingleLine(account.value) && Boolean(account.value.trim()) && (account.label === undefined || isSingleLine(account.label))
    : (account.format === undefined || account.format === 'codes') && Array.isArray(account.codes) && account.codes.length > 0 &&
      account.codes.every(code => typeof code === 'string' && Boolean(code.trim()))
  return validContent && typeof account.id === 'string' && account.id.length > 0 &&
    typeof account.service === 'string' && Boolean(account.service.trim()) && typeof account.identifier === 'string' &&
    (account.website === undefined || (typeof account.website === 'string' && customFaviconHost(account.website) === account.website)) &&
    (account.favicon === undefined || (Boolean(account.website) && isCustomFavicon(account.favicon)))
}

function isSheet(value: unknown): value is SheetState {
  if (!value || typeof value !== 'object') return false
  const { accounts, draft } = value as { accounts?: unknown; draft?: Partial<Draft> }
  if (!Array.isArray(accounts) || !accounts.every(isAccount) || !draft) return false
  const ids = new Set(accounts.map(account => account.id))
  return ids.size === accounts.length && typeof draft.service === 'string' &&
    (draft.website === undefined || typeof draft.website === 'string') &&
    (draft.format === undefined || draft.format === 'codes' || draft.format === 'single') &&
    (draft.value === undefined || isSingleLine(draft.value)) && (draft.label === undefined || isSingleLine(draft.label)) &&
    typeof draft.identifier === 'string' && typeof draft.text === 'string' &&
    (draft.editingId === null || (typeof draft.editingId === 'string' && ids.has(draft.editingId)))
}

async function readPayload(compressed: ArrayBuffer) {
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxPayloadSize) throw new BackupFailure('backupTooLarge')
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    const state: unknown = JSON.parse(parts.join(''))
    if (!isSheet(state)) throw new BackupFailure('backupInvalid')
    const normalized = new Map<string, string>()
    for (const account of state.accounts) {
      if (!account.favicon) continue
      const icon = normalized.get(account.favicon) ?? await normalizeStoredFavicon(account.favicon)
      if (!icon) throw new BackupFailure('backupInvalid')
      normalized.set(account.favicon, icon)
      account.favicon = icon
    }
    return state
  } catch (error) {
    if (error instanceof BackupFailure) throw error
  }
  throw new BackupFailure('backupInvalid')
}

async function restoreBackup(file: File, passphrase: string) {
  if (file.size > maxFileSize) throw new BackupFailure('backupTooLarge')
  if (file.size <= headerSize + 16) throw new BackupFailure('backupInvalid')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = bytes.subarray(0, headerSize)
  if (!magic.every((byte, index) => header[index] === byte)) throw new BackupFailure('backupInvalid')
  if (header[4] !== version || !algorithms.every((id, index) => header[5 + index] === id)) {
    throw new BackupFailure('backupUnsupported')
  }
  // Check the work factor before using it. An unauthenticated file controls these bytes.
  if (new DataView(header.buffer).getUint32(8) !== iterations) throw new BackupFailure('backupInvalid')
  const { key, params } = await cipher(passphrase, header, 'decrypt')
  let compressed: ArrayBuffer
  try {
    compressed = await crypto.subtle.decrypt(params, key, bytes.subarray(headerSize))
  } catch {
    throw new BackupFailure('backupLocked')
  }
  return readPayload(compressed)
}

self.onmessage = async ({ data }: MessageEvent<BackupRequest>) => {
  let result: BackupResult
  try {
    result = data.action === 'export'
      ? { action: 'export', file: await exportBackup(data.state, data.passphrase) }
      : { action: 'restore', state: await restoreBackup(data.file, data.passphrase) }
  } catch (error) {
    result = { action: 'error', error: error instanceof BackupFailure ? error.code : 'backupFailed' }
  }
  self.postMessage(result)
}
