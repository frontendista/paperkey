import type { SheetState } from '../types'
import { fromBase64, toBase64 } from './encoding'

export const sheetKey = 'backup-code-printer.sheet.v2'

export async function encryptSheet(key: CryptoKey, state: SheetState) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(state))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return toBase64(iv) + '.' + toBase64(new Uint8Array(ciphertext))
}

export async function decryptSheet(key: CryptoKey, record: string): Promise<SheetState> {
  const parts = record.split('.')
  if (parts.length !== 2) throw new Error('Invalid sheet')
  const [iv, ciphertext] = parts
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(ciphertext),
  )
  // Only an authenticated sheet written by this version reaches JSON.parse.
  return JSON.parse(new TextDecoder().decode(plaintext))
}
