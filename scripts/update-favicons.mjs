// Manual curation only. Run `node scripts/update-favicons.mjs` with the
// project's Playwright Chromium installed. Review the icons before committing.
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const catalog = new URL('../src/features/backup-codes/catalog/', import.meta.url)
const files = ['global.json', 'en.json', 'cs.json']
const services = (await Promise.all(files.map(async file =>
  JSON.parse(await readFile(new URL(file, catalog), 'utf8')),
))).flat()
const domains = services.map(service => service.domain).sort()
if (!domains.length || new Set(domains).size !== domains.length) {
  throw new Error('Expected a catalog of unique service domains.')
}
for (const domain of domains) {
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) {
    throw new Error(`Invalid catalog domain: ${domain}`)
  }
}

// Accept known raster formats by signature. HTML and SVG never enter the decoder.
function rasterType(bytes) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (bytes.subarray(0, 4).toString('hex') === '00000100') return 'image/x-icon'
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg'
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif'
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  throw new Error('Unsupported image signature')
}

// Keep an already optimized 32 px PNG when it contains only raster chunks.
// Re-encode other formats, sizes, or images with metadata through the canvas.
function isCompactPng(bytes) {
  if (bytes.readUInt32BE(16) !== 32 || bytes.readUInt32BE(20) !== 32) return false
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const chunk = bytes.toString('ascii', offset + 4, offset + 8)
    offset += 12 + bytes.readUInt32BE(offset)
    if (chunk === 'IEND') return offset === bytes.length
    if (!['IHDR', 'PLTE', 'tRNS', 'IDAT'].includes(chunk)) return false
  }
  return false
}

async function readIcon(page, url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  // The favicon caches return a generic image with HTTP 404 for a missing icon.
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  const type = rasterType(bytes)
  const source = `data:${type};base64,${bytes.toString('base64')}`
  const png = await page.evaluate(async source => {
    const image = new Image(32, 32)
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    const scale = 32 / Math.max(image.naturalWidth, image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image, (32 - width) / 2, (32 - height) / 2, width, height)
    const pixels = new Uint32Array(context.getImageData(0, 0, 32, 32).data.buffer)
    if (new Set(pixels).size < 2) throw new Error('Blank icon')
    return canvas.toDataURL('image/png')
  }, source)
  return type === 'image/png' && source.length < png.length && isCompactPng(bytes) ? source : png
}

// Prefer a declared icon or a more representative source for these sites.
const preferredSources = new Map([
  ['codeberg.org', 'https://codeberg.org/assets/img/favicon.png'],
  ['ea.com', 'https://www.ea.com/_next/static/media/favicon.3156aee2.ico'],
  ['epicgames.com', 'https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&size=32&url=https://store.epicgames.com'],
  ['nordaccount.com', 'https://sb.nordcdn.com/m/c6c5d41677e185c/original/favicon.png'],
  ['orcid.org', 'https://info.orcid.org/wp-content/uploads/2019/11/orcid_64x64.png'],
  ['ubisoft.com', 'https://www.ubisoft.com/favicon.ico'],
])

async function getIcon(page, domain) {
  const sources = [
    `https://www.google.com/s2/favicons?domain=${domain}&sz=32`,
    `https://www.google.com/s2/favicons?domain=www.${domain}&sz=32`,
    `https://${domain}/favicon.ico`,
    `https://icons.duckduckgo.com/ip3/${domain}.ico`,
  ]
  if (preferredSources.has(domain)) sources.unshift(preferredSources.get(domain))
  const errors = []
  for (const url of sources) {
    try {
      const icon = await readIcon(page, url)
      console.log(`${domain}  ${url}`)
      return [domain, icon]
    } catch (error) {
      errors.push(`${url}: ${error.message}`)
    }
  }
  throw new Error(`${domain}: ${errors.join(', ')}`)
}

const browser = await chromium.launch()
const icons = []
const failures = []
try {
  const page = await browser.newPage()
  // This blank page only decodes local raster data.
  await page.route('**/*', route => route.abort())
  for (let start = 0; start < domains.length; start += 8) {
    const batch = domains.slice(start, start + 8)
    const results = await Promise.allSettled(batch.map(domain => getIcon(page, domain)))
    for (const result of results) {
      if (result.status === 'fulfilled') icons.push(result.value)
      else failures.push(result.reason.message)
    }
  }
} finally {
  await browser.close()
}
if (failures.length) throw new Error(failures.join('\n'))

const temporary = new URL(`favicons.${process.pid}.tmp`, catalog)
try {
  await writeFile(temporary, JSON.stringify(Object.fromEntries(icons), null, 2) + '\n')
  await rename(temporary, new URL('favicons.json', catalog))
} finally {
  await rm(temporary, { force: true })
}
