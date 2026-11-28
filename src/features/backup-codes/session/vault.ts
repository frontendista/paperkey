import type { SheetState } from '../types'

export const sheetKey = 'backup-code-printer.sheet.v1'
export const clearKey = sheetKey + '.clear'
export const shareKey = sheetKey + '.share'

// Cookies share a host across ports. Each app origin needs its own key.
function cookieName() {
  const prefix = location.protocol === 'https:' ? '__Host-' : ''
  return prefix + 'bcp-session-' + (location.port || 'default')
}

function writeCookie(value: string, expire = false) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = cookieName() + '=' + value + '; Path=/; SameSite=Strict' +
    secure + (expire ? '; Max-Age=0' : '')
}

export function readToken() {
  const prefix = cookieName() + '='
  return document.cookie.split('; ').find(cookie => cookie.startsWith(prefix))?.slice(prefix.length) ?? null
}

export function createToken() {
  const token = randomShare()
  writeCookie(token)
  if (readToken() !== token) throw new Error('Session cookies unavailable')
  return token
}

export function forgetToken() {
  writeCookie('', true)
}

function toBase64(bytes: Uint8Array) {
  const chunks: string[] = []
  for (let start = 0; start < bytes.length; start += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + 8192)))
  }
  return btoa(chunks.join(''))
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0))
}

export function randomShare() {
  return toBase64(crypto.getRandomValues(new Uint8Array(32)))
}

export async function deriveKey(token: string, localShare: string) {
  // The host can receive the cookie. The independent local share stays in this origin's storage.
  const material = await crypto.subtle.importKey('raw', fromBase64(localShare), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: fromBase64(token), info: new TextEncoder().encode(sheetKey) },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function encryptSheet(key: CryptoKey, state: SheetState) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(state))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return toBase64(iv) + '.' + toBase64(new Uint8Array(ciphertext))
}

export async function decryptSheet(key: CryptoKey, record: string): Promise<SheetState> {
  const [iv, ciphertext] = record.split('.')
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(ciphertext),
  )
  // Only an authenticated sheet written by this version reaches JSON.parse.
  return JSON.parse(new TextDecoder().decode(plaintext))
}
