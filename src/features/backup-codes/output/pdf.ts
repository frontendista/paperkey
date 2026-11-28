import * as fontkit from '@pdf-lib/fontkit'
import {
  concatTransformationMatrix, endMarkedContent, PDFDocument, PDFFont, PDFHexString,
  PDFName, PDFOperator, PDFOperatorNames, PDFPage, popGraphicsState, pushGraphicsState, rgb,
} from 'pdf-lib'
import geist from './fonts/geist-latin.ttf?url'
import geistExtended from './fonts/geist-latin-ext.ttf?url'
import fira from './fonts/fira-code-latin.ttf?url'
import firaExtended from './fonts/fira-code-latin-ext.ttf?url'
import { boxSize, fontString, paper, rightToLeft, styles, wording } from './paper'
import type { SheetPage, TextItem } from './paper'

function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

type VariableFont = fontkit.Font & { getVariation(axes: { wght: number }): fontkit.Font }

async function fontSource(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not read the local print font.')
  const data = new Uint8Array(await response.arrayBuffer())
  return { data, font: fontkit.create(data) as VariableFont }
}

async function pdfTypeface(document: PDFDocument) {
  // Fontkit needs TrueType outlines when it creates PDF subsets from the Fontsource faces.
  const [sans, sansExtended, mono, monoExtended] = await Promise.all(
    [geist, geistExtended, fira, firaExtended].map(fontSource),
  )
  const embedded = new Map<string, PDFFont>()

  return async (item: TextItem) => {
    const { family, weight } = styles[item.style]
    const sources = family === styles.code.family ? [mono, monoExtended] : [sans, sansExtended]
    const runs: { source: typeof sans; text: string }[] = []
    for (const char of item.text) {
      const source = sources.find(({ font }) => font.hasGlyphForCodePoint(char.codePointAt(0)!))
      if (!source || /\p{Mark}/u.test(char)) return null
      const last = runs.at(-1)
      if (last?.source === source) last.text += char
      else runs.push({ source, text: char })
    }

    const result: { font: PDFFont; text: string }[] = []
    for (const { source, text } of runs) {
      const name = `${source.font.familyName}-${sources.indexOf(source)}-${weight}`.replaceAll(' ', '')
      let font = embedded.get(name)
      if (!font) {
        document.registerFontkit({ create: () => source.font.getVariation({ wght: weight }) })
        font = await document.embedFont(source.data, {
          subset: true, customName: name, features: { calt: false, liga: false, clig: false },
        })
        embedded.set(name, font)
      }
      result.push({ font, text })
    }
    return result
  }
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
  const actualText = doc.context.obj({ ActualText: PDFHexString.fromText(item.text) })
  page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Span'), actualText.toString()]))
  page.drawImage(image, { x: item.x - pad, y: paper.height - item.y - descent, width, height })
  page.pushOperators(endMarkedContent())
}

export async function savePdf(pages: SheetPage[]) {
  const doc = await PDFDocument.create()
  const language = pages[0].language
  doc.setTitle(wording[language].title)
  doc.setLanguage(language)
  const getRuns = await pdfTypeface(doc)

  for (const sheet of pages) {
    const page = doc.addPage([paper.width, paper.height])
    for (const item of sheet.items) {
      const y = paper.height - item.y
      if (item.kind === 'line') {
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
        const runs = await getRuns(item)
        if (!runs) {
          await drawSystemText(doc, page, item)
          continue
        }
        const { size, ink } = styles[item.style]
        const widths = runs.map(({ font, text }) => font.widthOfTextAtSize(text, size))
        const naturalWidth = widths.reduce((sum, width) => sum + width, 0)
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(item.width / (naturalWidth || 1), 0, 0, 1, item.x, y))
        let x = 0
        for (const [index, { font, text }] of runs.entries()) {
          page.drawText(text, { font, size, x, y: 0, color: color(ink) })
          x += widths[index]
        }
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
