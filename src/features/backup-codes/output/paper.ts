export const paper = { width: 595.28, height: 841.89, margin: 36 }

export type Language = 'en' | 'cs'

export const wording = {
  en: {
    sheetTitle: 'Recovery sheet', sheetFilename: 'recovery-sheet.pdf',
    title: 'Recovery codes', continued: 'CONTINUED', page: 'Page',
    generated: 'Generated', locale: 'en-GB', filename: 'recovery-codes.pdf',
  },
  cs: {
    sheetTitle: 'List pro obnovení přístupu', sheetFilename: 'list-pro-obnoveni-pristupu.pdf',
    title: 'Záložní kódy', continued: 'POKRAČOVÁNÍ', page: 'Strana',
    generated: 'Vygenerováno', locale: 'cs-CZ', filename: 'zalozni-kody.pdf',
  },
}

const sans = '"Recovery Sans", Arial, sans-serif'
const mono = '"Recovery Mono", monospace'

export const styles = {
  label: { size: 8, weight: 400, family: mono, ink: '#505851' },
  legend: { size: 10, weight: 400, family: sans, ink: '#505851' },
  service: { size: 12, weight: 700, family: sans, ink: '#202720' },
  account: { size: 12, weight: 400, family: sans, ink: '#202720' },
  code: { size: 12, weight: 400, family: mono, ink: '#202720' },
  footer: { size: 9, weight: 400, family: sans, ink: '#505851' },
}
export type TextStyle = keyof typeof styles

export interface TextItem {
  kind: 'text'
  text: string
  style: TextStyle
  x: number
  y: number
  width: number
}

export interface LineItem {
  kind: 'line'
  x: number
  y: number
  x2: number
  y2: number
  stroke: number
  color: string
  dash?: number[]
}

export interface Checkbox {
  kind: 'checkbox'
  x: number
  y: number
}

export const boxSize = 9
export const faviconSize = 12
export interface FaviconItem {
  kind: 'favicon'
  src: string
  x: number
  y: number
}
export type PaperItem = TextItem | LineItem | Checkbox | FaviconItem
export interface SheetPage {
  title: string
  filename: string
  number: number
  total: number
  language: Language
  items: PaperItem[]
}

export function fontString(style: TextStyle) {
  const { size, family, weight } = styles[style]
  return `${weight} ${size}px ${family}`
}

export function rightToLeft(text: string) {
  const firstLetter = text.match(/\p{Letter}/u)?.[0] ?? ''
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u.test(firstLetter)
}
