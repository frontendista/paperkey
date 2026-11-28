import { CodeImportError } from './errors'

const providerPrefix = /^(?:Google(?: Account)?|GitHub|Microsoft|Dropbox|Discord|Mozilla|Firefox|Proton)(?:\s*[-–:]\s*|\s+|$)/i
const heading = /^(?:(?:save )?(?:your )?(?:(?:2FA|two[- ](?:factor|step)(?: authentication| verification)?)\s+)?(?:backup|recovery|back-up) codes(?: for [^:]+)?|záložní kódy)\s*:?$/i
const note = /^(?:Keep these (?:backup |recovery )?codes (?:somewhere safe but accessible|in a safe place)|(?:You can (?:only )?use each (?:backup |recovery )?code (?:only )?once)|Each (?:backup |recovery )?code can (?:only )?be used (?:only )?once)\.?$/i
const generated = /^(?:Date generated|Generated(?: on)?|Datum vytvoření):\s*\d[^\n]*$/i
const metadata = /^(?:Account(?: identifier)?|Service(?: name)?|Provider|Username|E-?mail):[ \t]+\S/i

function isHeading(label: string) {
  return label.length <= 512 && heading.test(label.replace(providerPrefix, ''))
}

function numberedCells(row: string) {
  const text = row.trimStart()
  const marker = /(?:^|(?<=[ \t]{2})|(?<=\t))(?:([1-9]\d{0,2})[.)]|\(([1-9]\d{0,2})\))[ \t]/gu
  if (!/^[1-9(]/u.test(text)) return []
  const marks = Array.from(text.matchAll(marker))
  if (marks[0]?.index !== 0) return []
  return marks.map((match, index) => {
    const value = text.slice(match.index + match[0].length, marks[index + 1]?.index)
    return { number: match[1] ?? match[2], value: index + 1 < marks.length ? value.trimEnd() : value }
  })
}

// Four-digit groups often belong to one code. Require a column separator and
// two complete, recognizable codes before splitting an unnumbered row.
function isCompleteCode(cell: string): boolean {
  return /^\d{4} \d{4}$/.test(cell)
    || (cell.length >= 6 && /^[A-Za-z\d!#$%&*+./:=?@^_~-]+$/.test(cell) && /[\d-]/.test(cell))
}

export function extractCodes(text: string): string {
  // Except for list markers and recognized column gaps, return the original
  // line. Trimming, case conversion and Unicode normalization can change a code.
  const rows = text.split(/\r\n|[\r\n]/).filter(row => row.trim())
  const hasHeading = rows.some(row => isHeading(row.trim()))
  const numbers = new Set<string>()
  const parsed = new Map<number, ReturnType<typeof numberedCells>>()
  const pairs = new Map<number, { cells: string[]; start: number }>()
  const columnCounts = new Map<number, number>()
  for (const [index, row] of rows.entries()) {
    const items = numberedCells(row)
    if (items.length && items.every(item => item.value.trim())) {
      for (const item of items) numbers.add(item.number)
      parsed.set(index, items)
    } else {
      const cells = row.split(/[ \t]{2,}|\t/)
      if (cells.length !== 2 || !cells.every(isCompleteCode)) continue
      const start = row.length - cells[1].length
      pairs.set(index, { cells, start })
      columnCounts.set(start, (columnCounts.get(start) ?? 0) + 1)
    }
  }
  const hasList = hasHeading || (numbers.has('1') && numbers.size >= 2)
  const codes: string[] = []
  for (const [index, row] of rows.entries()) {
    const label = row.trim()
    if (isHeading(label) || (hasHeading && (note.test(label) || generated.test(label) || metadata.test(label)))) continue
    if (!label.replace(providerPrefix, '') && isHeading(rows[index + 1]?.trim() ?? '')) continue

    const items = parsed.get(index)
    if (hasList && items) {
      for (const item of items) codes.push(item.value)
      continue
    }
    const pair = pairs.get(index)
    // A single space-padded line could be one code. Split only an explicit
    // tab or a column that aligns across multiple rows.
    if (pair && (row.includes('\t') || (columnCounts.get(pair.start) ?? 0) > 1)) codes.push(...pair.cells)
    else codes.push(row)
  }
  if (codes.length === 0) throw new CodeImportError('empty')
  return codes.join('\n')
}

export function decodeText(bytes: Uint8Array): string {
  let encoding = 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be'
  let text: string
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    throw new CodeImportError('malformed')
  }
  if (/[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f-\x9f]/u.test(text) || text.startsWith('%PDF-')) {
    throw new CodeImportError('malformed')
  }
  return text
}
