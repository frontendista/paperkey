export const iterations = 600_000
export const aes = { name: 'AES-GCM', length: 256 } as const

export async function passwordKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, extractable = false) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations, salt }, material,
    aes, extractable, ['encrypt', 'decrypt'])
}
