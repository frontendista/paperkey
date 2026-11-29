import { CodeImportError } from './errors'
import { decodeText, extractCodes } from './text'

export { CodeImportError, getImportError, type ImportErrorReason } from './errors'

const formats: Record<string, string> = { 'application/pdf': 'pdf', 'text/plain': 'txt' }
export const codeFileAccept = [...Object.keys(formats), '.pdf', '.txt']

export function codeFileFormat(name: string, type: string) {
  const extension = name.match(/\.([^.]+)$/)?.[1].toLowerCase()
  const format = extension ?? formats[type]
  return format === 'pdf' || format === 'txt' ? format : undefined
}

export async function readCodeFile(file: File): Promise<string> {
  const format = codeFileFormat(file.name, file.type)
  if (!format) throw new CodeImportError('unsupported')
  if (file.size > 5 * 1024 * 1024) throw new CodeImportError('oversized')
  if (file.size === 0) throw new CodeImportError('empty')

  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new CodeImportError('unreadable')
  }
  if (format === 'txt') return extractCodes(decodeText(bytes))

  const decoder = new TextDecoder('latin1')
  if (!/%PDF-\d\.\d/u.test(decoder.decode(bytes.subarray(0, 1024)))
    || !/%%EOF[\0\t\n\f\r ]*$/u.test(decoder.decode(bytes.subarray(-1024)))) {
    throw new CodeImportError('malformed')
  }
  try {
    const { readPdf } = await import('./pdf')
    return extractCodes(await readPdf(bytes))
  } catch (error) {
    if (error instanceof CodeImportError) throw error
    throw new CodeImportError('unreadable')
  }
}
