import { aes } from '../backup/crypto'
import { fromBase64, toBase64 } from './encoding'
import { sheetKey } from './vault'

const ticketKey = sheetKey + '.unlock'
const database = 'paperkey-session'

function cookieName() {
  return (location.protocol === 'https:' ? '__Host-' : '') + 'paperkey-unlock-' + (location.port || 'default')
}

function writeCookie(value: string) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = cookieName() + '=' + value + '; Path=/; SameSite=Strict' + secure + (value ? '' : '; Max-Age=0')
}

function sessionId(create: boolean) {
  const prefix = cookieName() + '='
  const read = () => document.cookie.split('; ').find(cookie => cookie.startsWith(prefix))?.slice(prefix.length)
  let session = read()
  if (!session && create) {
    writeCookie(crypto.randomUUID())
    session = read()
  }
  if (!session) throw new Error('Session cookie unavailable')
  return session
}

async function bindingId(binding: Uint8Array<ArrayBuffer>) {
  return toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', binding)))
}

async function wrappingKey(binding: Uint8Array<ArrayBuffer>, create: boolean, keepId?: string): Promise<CryptoKey> {
  const id = await bindingId(binding)
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('keys')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    const previous = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const read = db.transaction('keys').objectStore('keys').get(id)
      read.onsuccess = () => resolve(read.result)
      read.onerror = () => reject(read.error)
    })
    if (previous) return previous
    if (!create) throw new Error('Session key unavailable')
    const key = await crypto.subtle.generateKey(aes, false, ['wrapKey', 'unwrapKey'])
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('keys', 'readwrite')
      const store = tx.objectStore('keys')
      // Keep the previous sheet usable in other tabs if saving the replacement fails.
      const ids = store.getAllKeys()
      ids.onsuccess = () => {
        for (const oldId of ids.result) if (oldId !== keepId) store.delete(oldId)
        store.put(key, id)
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    return key
  } finally { db.close() }
}

export function forgetUnlock() {
  try { sessionStorage.removeItem(ticketKey) } catch { /* Storage can be disabled. */ }
}

export function forgetBrowserSession() {
  forgetUnlock()
  try { writeCookie('') } catch { /* Cookies can be disabled. */ }
  try { indexedDB.deleteDatabase(database) } catch { /* IndexedDB is optional. */ }
}

function wrapParams(salt: string, iv: Uint8Array<ArrayBuffer>, create: boolean) {
  const additionalData = new TextEncoder().encode(sessionId(create) + '.' + salt)
  return { name: 'AES-GCM', iv, additionalData }
}

export async function rememberUnlock(key: CryptoKey, salt: string, previousSalt?: string) {
  const params = wrapParams(salt, crypto.getRandomValues(new Uint8Array(12)), true)
  const keepId = previousSalt && await bindingId(new TextEncoder().encode(sessionId(false) + '.' + previousSalt))
  const wrapper = await wrappingKey(params.additionalData, true, keepId)
  const wrapped = await crypto.subtle.wrapKey('raw', key, wrapper, params)
  const sessionKey = await crypto.subtle.unwrapKey('raw', wrapped, wrapper, params, aes, false, ['encrypt', 'decrypt'])
  sessionStorage.setItem(ticketKey, toBase64(params.iv) + '.' + toBase64(new Uint8Array(wrapped)))
  return sessionKey
}

export async function resumeUnlock(salt: string) {
  try {
    const ticket = sessionStorage.getItem(ticketKey)
    if (!ticket) return
    const [iv, wrapped] = ticket.split('.')
    const params = wrapParams(salt, fromBase64(iv), false)
    const wrapper = await wrappingKey(params.additionalData, false)
    return await crypto.subtle.unwrapKey('raw', fromBase64(wrapped), wrapper, params, aes, false, ['encrypt', 'decrypt'])
  } catch {
    forgetUnlock()
  }
}
