export function toBase64(bytes: Uint8Array) {
  const chunks: string[] = []
  for (let start = 0; start < bytes.length; start += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + 8192)))
  }
  return btoa(chunks.join(''))
}

export function fromBase64(value: string) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0))
}
