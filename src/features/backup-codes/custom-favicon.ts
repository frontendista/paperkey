import tlds from './catalog/public-tlds.txt?raw'

// Delegated TLDs from https://data.iana.org/TLD/tlds-alpha-by-domain.txt (2026-11-29).
const publicTlds = new Set(tlds.trim().split(/\s+/))
const iconSize = 32
const maxSourceBytes = 64 * 1024
const maxSourceDimension = 256
const maxStoredBytes = 8 * 1024
const dataUrlPrefix = 'data:image/png;base64,'

export function customFaviconHost(value: string): string | undefined {
  const input = value.replace(/^ +| +$/g, '')
  if (!input || /[\\\s\u0000-\u001f\u007f]/u.test(input)) return
  const authority = input.replace(/^https?:\/\//i, '').split(/[/?#]/, 1)[0]
  if (!/^[^:@%]+(?::[0-9]+)?$/u.test(authority)) return

  try {
    const host = new URL(`https://${authority}`).hostname.replace(/\.$/, '')
    const labels = host.split('.')
    if (host.length > 253 || labels.length < 2 || !publicTlds.has(labels[labels.length - 1])) return
    if (labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return
    if (host.endsWith('.arpa') || /(?:^|\.)example\.(?:com|net|org)$/.test(host)) return
    return host
  } catch {
    return undefined
  }
}

// PNG signature, IHDR length, and IHDR type. Width and height follow at offsets 16 and 20.
const pngHeader = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]
const pngEnd = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
const storedHeader = dataUrlPrefix + 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAg' // Includes 32 × 32 dimensions.

// Rendering uses this cheap check. Restore also decodes and re-encodes the image.
export function isCustomFavicon(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(storedHeader)) return false
  const size = value.length - dataUrlPrefix.length
  return size >= 60 && size <= 4 * Math.ceil(maxStoredBytes / 3) && size % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(dataUrlPrefix.length))
}

async function readPng(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) return
  const bytes = new Uint8Array(maxSourceBytes)
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return bytes.subarray(0, size)
      if (value.length > maxSourceBytes - size) return
      bytes.set(value, size)
      size += value.length
    }
  } finally {
    reader.releaseLock()
  }
}

async function normalizePng(bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
  if (bytes.length < 45 || !pngHeader.every((byte, i) => bytes[i] === byte)) return
  if (!pngEnd.every((byte, i) => bytes[bytes.length - pngEnd.length + i] === byte)) return
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (!width || !height || Math.max(width, height) > maxSourceDimension) return

  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  try {
    if (signal?.aborted || image.width !== width || image.height !== height) return
    const canvas = typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.convertToBlob === 'function'
      ? new OffscreenCanvas(iconSize, iconSize)
      : document.createElement('canvas')
    canvas.width = canvas.height = iconSize
    const context = canvas.getContext('2d')
    if (!context) return
    const scale = iconSize / Math.max(width, height)
    const scaledWidth = width * scale
    const scaledHeight = height * scale
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, (iconSize - scaledWidth) / 2, (iconSize - scaledHeight) / 2, scaledWidth, scaledHeight)

    let url: string
    if ('convertToBlob' in canvas) {
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      if (blob.size > maxStoredBytes) return
      url = dataUrlPrefix + btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))
    } else {
      url = canvas.toDataURL('image/png')
    }
    if (!signal?.aborted && isCustomFavicon(url)) return url
  } finally {
    image.close()
  }
}

export async function normalizeStoredFavicon(value: string): Promise<string | undefined> {
  if (!isCustomFavicon(value)) return
  try {
    const binary = atob(value.slice(dataUrlPrefix.length))
    if (binary.length > maxStoredBytes) return
    return await normalizePng(Uint8Array.from(binary, c => c.charCodeAt(0)))
  } catch {
    return undefined
  }
}

export async function fetchCustomFavicon(host: string, signal: AbortSignal): Promise<string | undefined> {
  const hostname = customFaviconHost(host)
  if (!hostname || signal.aborted || navigator.onLine === false) return
  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), 8000)
  try {
    const requestSignal = AbortSignal.any([signal, controller.signal])
    // Icon Horse redirects www hosts to this form. Keep the request on the provider.
    const domain = hostname.split('.').length > 2 ? hostname.replace(/^www\./, '') : hostname
    const response = await fetch(`https://icon.horse/icon/${domain}/32?fallback=404`, {
      signal: requestSignal, mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', redirect: 'error',
    })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || type !== 'image/png' || response.headers.get('x-icon-fallback') === 'true') return
    if (Number(response.headers.get('content-length')) > maxSourceBytes) return
    const bytes = await readPng(response)
    if (bytes && !requestSignal.aborted) return await normalizePng(bytes, requestSignal)
  } catch {
    return undefined
  } finally {
    clearTimeout(deadline)
    controller.abort()
  }
}
