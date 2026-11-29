import fontkit from '@pdf-lib/fontkit'
import type { PDFImage } from 'pdf-lib'
import {
  beginText, concatTransformationMatrix, endText, PDFDocument, PDFHexString, PDFPage,
  popGraphicsState, pushGraphicsState, rgb, setFontAndSize, setTextMatrix, showText,
} from 'pdf-lib'
import regular from './fonts/LiberationSans-Regular.ttf?url'
import bold from './fonts/LiberationSans-Bold.ttf?url'
import mono from './fonts/LiberationMono-Regular.ttf?url'
import { boxSize, faviconSize, fontString, paper, rightToLeft, styles, wording } from './paper'
import type { SheetPage, TextItem } from './paper'

function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

async function embedTypeface(doc: PDFDocument, url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not read the local print font.')
  const font = await doc.embedFont(await response.arrayBuffer(), {
    subset: true, features: { calt: false, liga: false, clig: false },
  })
  return { font, coverage: new Set(font.getCharacterSet()) }
}

// Use the browser's shaping and local fallback fonts for scripts outside the embedded faces.
async function drawSystemText(doc: PDFDocument, page: PDFPage, item: TextItem) {
  const { size, ink } = styles[item.style]
  const font = fontString(item.style)
  await document.fonts.load(font, item.text)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  context.font = font
  context.direction = rightToLeft(item.text) ? 'rtl' : 'ltr'
  context.textAlign = 'left'
  const metrics = context.measureText(item.text)
  const scaleX = item.width / (metrics.width || 1)
  const pad = 2 + Math.ceil(Math.max(0, metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxRight - metrics.width) * scaleX)
  const ascent = Math.ceil(Math.max(size, metrics.actualBoundingBoxAscent)) + 1
  const descent = Math.ceil(Math.max(size / 3, metrics.actualBoundingBoxDescent)) + 1
  const width = Math.ceil(item.width) + 2 * pad
  const height = ascent + descent
  const dpiScale = 4
  canvas.width = width * dpiScale
  canvas.height = height * dpiScale
  context.scale(dpiScale, dpiScale)
  context.translate(pad, ascent)
  context.scale(scaleX, 1)
  context.fillStyle = ink
  context.font = font
  context.direction = rightToLeft(item.text) ? 'rtl' : 'ltr'
  context.textAlign = 'left'
  context.fillText(item.text, 0, 0)
  const image = await doc.embedPng(canvas.toDataURL('image/png'))
  // A Type 3 glyph paints the shaped line and maps it back to its exact Unicode text.
  const pdf = doc.context
  const units = 1000 / size
  const advance = item.width * units
  const glyph = pdf.register(pdf.flateStream(
    `${advance} 0 d0\nq ${width * units} 0 0 ${height * units} ${-pad * units} ${-descent * units} cm /Image Do Q`,
  ))
  // Readers estimate Type 3 text size from the width of a lowercase m.
  const em = pdf.register(pdf.flateStream('600 0 d0'))
  const unicode = PDFHexString.fromText(item.text).asString().slice(4)
  const cmap = pdf.register(pdf.flateStream([
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Unicode def /CMapType 2 def',
    '1 begincodespacerange <01> <01> endcodespacerange',
    `1 beginbfchar <01> <${unicode}> endbfchar`,
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ].join('\n')))
  const face = pdf.register(pdf.obj({
    Type: 'Font', Subtype: 'Type3', FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
    FontBBox: [-pad * units, -descent * units, (width - pad) * units, ascent * units],
    CharProcs: { Line: glyph, m: em }, Encoding: { Type: 'Encoding', Differences: [1, 'Line', 'm'] },
    FirstChar: 1, LastChar: 2, Widths: [advance, 600],
    Resources: { XObject: { Image: image.ref } }, ToUnicode: cmap,
  }))
  const fontName = page.node.newFontDictionary('Fallback', face)
  page.pushOperators(beginText(), setFontAndSize(fontName, size),
    setTextMatrix(1, 0, 0, 1, item.x, paper.height - item.y), showText(PDFHexString.of('01')), endText())
}

export async function savePdf(pages: SheetPage[]) {
  const doc = await PDFDocument.create()
  const language = pages[0].language
  doc.setTitle(wording[language].title)
  doc.setLanguage(language)
  doc.registerFontkit(fontkit)
  const [body, heading, code] = await Promise.all([regular, bold, mono].map(url => embedTypeface(doc, url)))
  const icons = new Map<string, PDFImage>()

  for (const sheet of pages) {
    const page = doc.addPage([paper.width, paper.height])
    for (const item of sheet.items) {
      const y = paper.height - item.y
      if (item.kind === 'favicon') {
        let image = icons.get(item.src)
        if (!image) {
          image = await doc.embedPng(item.src)
          icons.set(item.src, image)
        }
        page.drawImage(image, { x: item.x, y: y - faviconSize, width: faviconSize, height: faviconSize })
      } else if (item.kind === 'line') {
        page.drawLine({
          start: { x: item.x, y }, end: { x: item.x2, y: paper.height - item.y2 },
          thickness: item.stroke, color: color(item.color),
        })
      } else if (item.kind === 'checkbox') {
        page.drawRectangle({
          x: item.x, y: y - boxSize, width: boxSize, height: boxSize,
          borderWidth: 0.8, borderColor: color('#69736b'),
        })
      } else if (item.width > 0) {
        const { family, weight, size, ink } = styles[item.style]
        const face = family === styles.code.family ? code : weight === 700 ? heading : body
        const complex = /[\p{Mark}\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u.test(item.text)
        if (complex || !Array.from(item.text).every(char => face.coverage.has(char.codePointAt(0)!))) {
          await drawSystemText(doc, page, item)
          continue
        }
        const naturalWidth = face.font.widthOfTextAtSize(item.text, size)
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(item.width / (naturalWidth || 1), 0, 0, 1, item.x, y))
        page.drawText(item.text, { font: face.font, size, x: 0, y: 0, color: color(ink) })
        page.pushOperators(popGraphicsState())
      }
    }
  }

  const bytes = new Uint8Array(await doc.save())
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = wording[language].filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Give the browser time to start the download before releasing its backing blob.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
