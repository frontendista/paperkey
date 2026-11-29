import type { Account } from '../types'
import { serviceFavicon } from '../services'
import { faviconSize, fontString, paper, wording } from './paper'
import type { Language, LineItem, PaperItem, SheetPage, TextItem, TextStyle } from './paper'

const left = paper.margin
const right = paper.width - paper.margin
const middle = (left + right) / 2 + 8
const columnWidth = right - middle
const bodyTop = 101
const bodyBottom = 774
const headerStep = 17
const codeStep = 16
const rowSpace = 4
const codeInset = 18
const columnGap = 12
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function line(x: number, y: number, x2: number, y2: number, stroke = 0.6, color = '#b9bfb9'): LineItem {
  return { kind: 'line', x, y, x2, y2, stroke, color }
}

function paperText() {
  const context = document.createElement('canvas').getContext('2d')!
  const measure = (text: string, style: TextStyle) => {
    context.font = fontString(style)
    return context.measureText(text).width
  }
  const textItem = (style: TextStyle, text: string, x: number, y: number, maxWidth = right - x): TextItem => ({
    kind: 'text', style, text, x, y, width: Math.min(measure(text, style), maxWidth),
  })

  function wrap(text: string, style: TextStyle, width: number, wordBreaks = false): string[] {
    return text.split(/\r\n|[\r\n]/u).flatMap(part => {
      if (measure(part, style) <= width) return [part]
      const chars = Array.from(segmenter.segment(part), entry => entry.segment)
      const widths = chars.map(char => measure(char, style))
      const lines: string[] = []
      for (let start = 0; start < chars.length;) {
        let end = start
        let lastSpace = start
        let used = 0
        while (end < chars.length && (used + widths[end] <= width || end === start)) {
          used += widths[end]
          end++
          if (wordBreaks && /\s/u.test(chars[end - 1])) lastSpace = end
        }
        if (end < chars.length && lastSpace > start) end = lastSpace
        lines.push(chars.slice(start, end).join(''))
        start = end
      }
      return lines
    })
  }
  return { textItem, measure, wrap }
}

export function paginateSheet(accounts: Account[], language: Language): SheetPage[] {
  const groups = accounts.filter(account => account.codes.length > 0)
  if (groups.length === 0) return []

  const { textItem, measure, wrap } = paperText()
  const labels = wording[language]
  const pages: PaperItem[][] = [[]]
  let items = pages[0]
  let y = bodyTop

  function nextPage() {
    items = []
    pages.push(items)
    y = bodyTop
  }

  for (const group of groups) {
    const favicon = serviceFavicon(group.service)
    const serviceInset = favicon ? faviconSize + 4 : 0
    const services = wrap(group.service, 'service', columnWidth - serviceInset, true)
    const identifiers = wrap(group.identifier, 'account', columnWidth, true)
    const headerLines = Math.max(services.length, identifiers.length)
    const maxHeaderLines = Math.floor((bodyBottom - bodyTop - 58) / headerStep)
    const firstBlockHeight = 40 + Math.min(headerLines, maxHeaderLines) * headerStep
    if (y + firstBlockHeight > bodyBottom && items.length > 0) nextPage()

    function header(start: number, count: number, continued: boolean) {
      const field = (label: string, values: string[], style: 'service' | 'account', x: number, inset = 0) => {
        items.push(textItem('label', label, x, y))
        values.slice(start, start + count).forEach((value, row) => {
          if (value) items.push(textItem(style, value, x + inset, y + 18 + row * headerStep, columnWidth - inset))
        })
      }
      if (favicon && services[start]) items.push({ kind: 'favicon', src: favicon, x: left, y: y + 18 - faviconSize })
      field(continued ? `${labels.service} / ${labels.continued}` : labels.service, services, 'service', left, serviceInset)
      field(labels.account, identifiers, 'account', middle)
      y += 18 + count * headerStep
      items.push(line(left, y - 6, right, y - 6))
      y += 11
    }

    // Very long account labels can fill a page by themselves.
    for (let start = 0; start < headerLines; start += maxHeaderLines) {
      if (start > 0) nextPage()
      header(start, Math.min(headerLines - start, maxHeaderLines), start > 0)
    }

    const repeatLines = headerLines <= maxHeaderLines ? headerLines : 2
    function continueGroup() {
      nextPage()
      header(0, repeatLines, true)
    }

    const widths = group.codes.map(code => /[\r\n]/u.test(code) ? Infinity : measure(code, 'code'))
    const columnStride = (count: number) => (right - left + columnGap) / count
    for (let index = 0; index < group.codes.length;) {
      const columns = [4, 3, 2].find(count => {
        const room = columnStride(count) - columnGap - codeInset
        return widths.slice(index, index + count).every(width => width <= room)
      }) ?? 1
      const stride = columnStride(columns)
      const width = stride - columnGap - codeInset
      const values = group.codes.slice(index, index + columns)
      const rows = wrap(values[0], 'code', width)
      const height = (rows.length - 1) * codeStep
      const freshRoom = bodyBottom - bodyTop - 29 - repeatLines * headerStep
      if (y > bodyBottom || (index > 0 && y + height > bodyBottom && height <= freshRoom)) continueGroup()
      for (let col = 0; col < values.length; col++) {
        items.push({ kind: 'checkbox', x: left + col * stride, y: y - 9 })
      }
      for (let row = 0; row < rows.length; row++) {
        if (y > bodyBottom) continueGroup()
        for (let col = 0; col < values.length; col++) {
          items.push(textItem('code', col === 0 ? rows[row] : values[col], left + col * stride + codeInset, y, width))
        }
        y += codeStep
      }
      y += rowSpace
      index += values.length
    }
    y += 11
  }

  function rightLabel(style: TextStyle, value: string, baseline: number) {
    return textItem(style, value, right - measure(value, style), baseline)
  }

  return pages.map((body, index) => {
    const pageNumber = `${labels.page} ${index + 1} / ${pages.length}`
    // A folded document with two ruled lines. Coordinates are in print points.
    const iconPoints = [[37, 38], [48, 38], [53, 43], [53, 58], [37, 58], [37, 38]]
    const iconLine = (x: number, y: number, x2: number, y2: number) =>
      line(x, y, x2, y2, 1.4, '#293b30')
    const items: PaperItem[] = [
      ...iconPoints.slice(1).map(([x, y], i) => iconLine(...iconPoints[i] as [number, number], x, y)),
      iconLine(48, 38, 48, 43), iconLine(48, 43, 53, 43),
      iconLine(40.5, 48, 49, 48), iconLine(40.5, 52.5, 47, 52.5),
      textItem('title', labels.title, 64, 56),
      rightLabel('label', labels.classification, 51),
      line(left, 76, right, 76, 1, '#404941'),
      ...body,
      line(left, 791, right, 791),
      textItem('footer', labels.instruction, left, 808),
      rightLabel('label', pageNumber, 808),
    ]
    return { number: index + 1, total: pages.length, language, items }
  })
}
