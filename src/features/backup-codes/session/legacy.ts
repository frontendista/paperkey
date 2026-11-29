import { fromBase64 } from './encoding'
import { decryptSheet } from './vault'

export const legacySheetKey = 'backup-code-printer.sheet.v1'
const shareKey = legacySheetKey + '.share'

// Cookies share a host across ports. Each app origin needs its own key.
function cookieName() {
  const prefix = location.protocol === 'https:' ? '__Host-' : ''
  return prefix + 'bcp-session-' + (location.port || 'default')
}

function readToken() {
  const prefix = cookieName() + '='
  return document.cookie.split('; ').find(cookie => cookie.startsWith(prefix))?.slice(prefix.length) ?? null
}

export async function readLegacySheet(record: string) {
  const token = readToken()
  const localShare = localStorage.getItem(shareKey)
  if (!token || !localShare) throw new Error('Legacy key unavailable')
  const material = await crypto.subtle.importKey('raw', fromBase64(localShare), 'HKDF', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: fromBase64(token), info: new TextEncoder().encode(legacySheetKey) },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  return decryptSheet(key, record)
}

export function removeLegacySheet() {
  localStorage.removeItem(shareKey)
  localStorage.removeItem(legacySheetKey)
  localStorage.removeItem(legacySheetKey + '.clear')
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  try { document.cookie = cookieName() + '=; Path=/; SameSite=Strict; Max-Age=0' + secure } catch { /* Cookies can be disabled. */ }
}
