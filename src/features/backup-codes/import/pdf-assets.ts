// Vite resolves these names to local build assets, including on a subpath.
// The map is loaded only when a PDF needs a character map or a fallback font.
const assets = import.meta.glob<string>([
  '/node_modules/pdfjs-dist/cmaps/*.bcmap',
  '/node_modules/pdfjs-dist/standard_fonts/*.{ttf,pfb}',
], { eager: true, import: 'default', query: '?url&no-inline' })

export async function readAsset(kind: string, filename: string) {
  const directory = kind === 'cMapUrl' ? 'cmaps' : 'standard_fonts'
  const url = assets[`/node_modules/pdfjs-dist/${directory}/${filename}`]
  if (!url) throw new Error('Unknown PDF resource')
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not load PDF resource')
  return new Uint8Array(await response.arrayBuffer())
}
