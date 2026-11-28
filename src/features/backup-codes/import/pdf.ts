import { AnnotationMode, getDocument, GlobalWorkerOptions, OPS, PasswordException, type PDFPageProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { CodeImportError } from './errors'

GlobalWorkerOptions.workerSrc = workerUrl

class LocalPdfAssets {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const { readAsset } = await import('./pdf-assets')
    return readAsset(kind, filename)
  }
}

// Read positioned text in chunks so compressed input cannot fill the editor
// with more text than the limit permits.
async function readLayout(page: PDFPageProxy, limit: number) {
  const reader = page.streamTextContent({ disableNormalization: true }).getReader()
  let layout = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    for (const item of (value as TextContent).items) {
      if (!('str' in item)) continue
      const em = Math.hypot(item.transform[0], item.transform[1])
      layout += item.str === ' ' && em > 0 && item.width > 1.5 * em ? '\t' : item.str
      if (item.hasEOL) layout += '\n'
      if (layout.length > limit) throw new CodeImportError('oversized')
    }
  }
  if (!layout.trim()) throw new CodeImportError('scanned')
  return layout
}

// PDF.js infers spaces and line breaks from glyph positions. It can also
// collapse literal spaces, even with Unicode normalization disabled. Restore
// those spaces from the drawing instructions and verify every visible glyph.
async function readExactText(page: PDFPageProxy, layout: string, limit: number) {
  const ops = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE })
  let cursor = 0
  let output = ''
  let trailing = ''
  for (const [index, op] of ops.fnArray.entries()) {
    if (op !== OPS.showText) continue
    const glyphs: (number | { unicode: string })[] = ops.argsArray[index][0]
    let space = ''
    let first = true
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') continue // TJ positioning adjustment
      for (const char of glyph.unicode) {
        if (/\s/u.test(char)) {
          space += char
        } else {
          const start = cursor
          while (cursor < layout.length && /\s/u.test(layout[cursor])) cursor++
          if (!layout.startsWith(char, cursor)) throw new CodeImportError('ambiguous')
          const gap = layout.slice(start, cursor)
          if (first && /[\n\t]/u.test(gap)) output += trailing + gap + space
          else output += (trailing + space) || gap
          output += char
          cursor += char.length
          space = ''
          trailing = ''
          first = false
        }
        if (output.length + trailing.length + space.length > limit) throw new CodeImportError('oversized')
      }
    }
    trailing += space
  }
  if (layout.slice(cursor).trim() || /[\u0000-\u0008\u000e-\u001f\u007f\ufffd]/u.test(output)) {
    throw new CodeImportError('ambiguous')
  }
  return output + trailing
}

export async function readPdf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const task = getDocument({
    data: bytes,
    BinaryDataFactory: LocalPdfAssets,
    useWorkerFetch: false,
    useWasm: false,
    maxImageSize: 0,
    disableWorkerRendering: true,
    stopAtErrors: true,
    verbosity: 0,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > 100) throw new CodeImportError('oversized')
    const pages: string[] = []
    let remaining = 500_000
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number)
      const layout = await readLayout(page, remaining)
      const text = await readExactText(page, layout, remaining)
      pages.push(text)
      remaining -= text.length + 1
      page.cleanup()
    }
    return pages.join('\n')
  } catch (error) {
    if (error instanceof CodeImportError) throw error
    if (error instanceof PasswordException) throw new CodeImportError('password')
    throw new CodeImportError('malformed')
  } finally {
    await task.destroy()
  }
}
