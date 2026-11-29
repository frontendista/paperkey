import type { Account } from '../types'
import { accountFavicon } from '../services'
import { faviconSize, fontString, paper, wording } from './paper'
import type { Language, LineItem, PaperItem, SheetPage, TextItem, TextStyle } from './paper'

const left = paper.margin
const right = paper.width - paper.margin
const bodyTop = paper.margin + 12
const bodyBottom = 774
const headerStep = 17
const continuationStep = 16
const headerGap = 7
const codeStep = 16
const rowSpace = 4
const codeInset = 18
const columnGap = 12
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function divider(y: number): LineItem {
  return { kind: 'line', x: left, y, x2: right, y2: y, stroke: 0.6, color: '#b9bfb9' }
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
  function wrapHeading(service: string, identifier: string, x: number) {
    const width = right - x
    const rows = wrap(service, 'service', width, true).map(line => [textItem('service', line, x, 0)])
    if (identifier) {
      const lastRow = rows[rows.length - 1]
      const accountX = x + lastRow[0].width
      const accountLines = wrap(`(${identifier})`, 'account', width, true)
      accountLines.forEach((line, index) => {
        if (index === 0 && measure(` ${line}`, 'account') <= right - accountX) {
          lastRow.push(textItem('account', ` ${line}`, accountX, 0))
        } else {
          rows.push([textItem('account', line, x, 0)])
        }
      })
    }
    return rows
  }
  return { textItem, measure, wrap, wrapHeading }
}

export function paginateAccounts(accounts: Account[], language: Language): PaperItem[][] {
  const groups = accounts.filter(account => account.format === 'single' ? account.value.trim() : account.codes.length > 0)
  if (groups.length === 0) return []

  const { textItem, measure, wrap, wrapHeading } = paperText()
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
    const favicon = accountFavicon(group)
    const headingX = left + (favicon ? faviconSize + 4 : 0)
    const headerLines = wrapHeading(group.service, group.identifier.trim(), headingX)
    const valueLabel = group.format === 'single' && group.label ? wrap(group.label, 'account', right - left, true) : []
    const maxHeaderLines = Math.floor((bodyBottom - bodyTop - continuationStep - headerGap) / headerStep)
    const firstBlockHeight = Math.min(headerLines.length, maxHeaderLines) * headerStep + headerGap + valueLabel.length * codeStep
    if (y + firstBlockHeight > bodyBottom && items.length > 0) nextPage()

    function header(start: number, count: number, continued: boolean) {
      if (continued) {
        items.push(textItem('label', labels.continued, left, y))
        y += continuationStep
      }
      if (favicon) items.push({ kind: 'favicon', src: favicon, x: left, y: y - faviconSize + 2 })
      headerLines.slice(start, start + count).forEach((line, row) => {
        for (const part of line) items.push({ ...part, y: y + row * headerStep })
      })
      y += count * headerStep + headerGap
      items.push(divider(y - codeStep))
    }

    // Very long account labels can fill a page by themselves.
    for (let start = 0; start < headerLines.length; start += maxHeaderLines) {
      if (start > 0) nextPage()
      header(start, Math.min(headerLines.length - start, maxHeaderLines), start > 0)
    }

    const repeatLines = headerLines.length <= maxHeaderLines ? headerLines.length : 2
    function continueGroup() {
      nextPage()
      header(0, repeatLines, true)
    }

    if (group.format === 'single') {
      for (const line of valueLabel) {
        if (y > bodyBottom) continueGroup()
        items.push(textItem('account', line, left, y))
        y += codeStep
      }
      for (const line of wrap(group.value, 'code', right - left, true)) {
        if (y > bodyBottom) continueGroup()
        items.push(textItem('code', line, left, y))
        y += codeStep
      }
      y += rowSpace + 8
      continue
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
      const freshRoom = bodyBottom - bodyTop - continuationStep - repeatLines * headerStep - headerGap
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
    y += 8
  }

  return pages
}

export function addSheetFooters(pages: PaperItem[][], language: Language, generatedAt: Date, hasSingleValues: boolean): SheetPage[] {
  if (!pages.length) return []
  const { textItem, measure } = paperText()
  const labels = wording[language]
  const timestamp = generatedAt.toLocaleString(labels.locale, { dateStyle: 'long', timeStyle: 'short' })
  const footer = textItem('footer', `${labels.generated} ${timestamp}`, left, 808)
  return pages.map((body, index) => {
    const pageNumber = `${labels.page} ${index + 1} / ${pages.length}`
    const items: PaperItem[] = [
      ...body,
      divider(791),
      footer,
      textItem('label', pageNumber, right - measure(pageNumber, 'label'), 808),
    ]
    const title = hasSingleValues ? labels.sheetTitle : labels.title
    const filename = hasSingleValues ? labels.sheetFilename : labels.filename
    return { number: index + 1, total: pages.length, language, title, filename, items }
  })
}
