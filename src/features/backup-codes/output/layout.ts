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
const frameInset = 15
const framePadding = 10
const legendGap = 4
const minFrameHeight = 2 * framePadding + codeStep
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function divider(y: number): LineItem {
  return { kind: 'line', x: left, y, x2: right, y2: y, stroke: 0.6, color: '#b9bfb9' }
}

function frameBorder(top: number, bottom: number, legend?: TextItem): LineItem[] {
  const edge = (x: number, y: number, x2: number, y2: number): LineItem => ({
    kind: 'line', x, y, x2, y2, stroke: 0.75, color: '#808980', dash: [4, 3],
  })
  const sides = [edge(left, top, left, bottom), edge(left, bottom, right, bottom), edge(right, top, right, bottom)]
  if (!legend) return [...sides, edge(left, top, right, top)]
  return [...sides, edge(left, top, legend.x - legendGap, top), edge(legend.x + legend.width + legendGap, top, right, top)]
}

function paperText() {
  const context = document.createElement('canvas').getContext('2d')!
  const metrics = (text: string, style: TextStyle) => {
    context.font = fontString(style)
    return context.measureText(text)
  }
  const measure = (text: string, style: TextStyle) => metrics(text, style).width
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
  function frameRows(value: string, label?: string) {
    const width = right - left - 2 * frameInset
    function rows(text: string, style: 'legend' | 'code'): TextItem[] {
      return wrap(text, style, width, true).map(line => {
        const bounds = metrics(line, style)
        const lineWidth = Math.min(bounds.width, width)
        const x = style === 'legend' ? left + frameInset : (left + right - lineWidth) / 2
        // Paper renderers use baselines. Measure the ink to center it on the row.
        const y = (bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2
        return { kind: 'text', style, text: line, x, y, width: lineWidth }
      })
    }
    return [...(label ? rows(label, 'legend') : []), ...rows(value, 'code')]
  }
  return { textItem, measure, wrap, wrapHeading, frameRows }
}

export function paginateAccounts(accounts: Account[], language: Language): PaperItem[][] {
  const groups = accounts.filter(account => account.format === 'single' ? account.value.trim() : account.codes.length > 0)
  if (groups.length === 0) return []

  const { textItem, measure, wrap, wrapHeading, frameRows } = paperText()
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
    const framed = group.format === 'single' ? frameRows(group.value, group.label) : []
    const minBody = framed.length ? minFrameHeight : 0
    const gapAfterHeader = framed.length ? 0 : headerGap
    const pageRoom = bodyBottom - bodyTop
    const maxHeaderLines = Math.floor((pageRoom - continuationStep - gapAfterHeader - minBody) / headerStep)
    const headerHeight = Math.min(headerLines.length, maxHeaderLines) * headerStep + gapAfterHeader
    const bodyRows = framed.length - (framed[0]?.style === 'legend' ? 1 : 0)
    const frameHeight = framed.length ? 2 * framePadding + bodyRows * codeStep : 0
    const firstBody = headerHeight + frameHeight <= pageRoom ? frameHeight : minBody
    if (y + headerHeight + firstBody > bodyBottom && items.length > 0) nextPage()

    function header(start: number, count: number, continued: boolean) {
      if (continued) {
        items.push(textItem('label', labels.continued, left, y))
        y += continuationStep
      }
      if (favicon) items.push({ kind: 'favicon', src: favicon, x: left, y: y - faviconSize + 2 })
      headerLines.slice(start, start + count).forEach((line, row) => {
        for (const part of line) items.push({ ...part, y: y + row * headerStep })
      })
      y += count * headerStep + gapAfterHeader
      if (group.format !== 'single') items.push(divider(y - codeStep))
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
      for (let index = 0; index < framed.length;) {
        if (index > 0) continueGroup()
        const top = y
        const legend = framed[index].style === 'legend' ? framed[index] : undefined
        const bodyStart = legend ? index + 1 : index
        const capacity = Math.floor((bodyBottom - top - 2 * framePadding) / codeStep)
        const rows = framed.slice(bodyStart, bodyStart + capacity)
        const bottom = top + 2 * framePadding + rows.length * codeStep
        items.push(...frameBorder(top, bottom, legend))
        if (legend) items.push({ ...legend, y: top + legend.y })
        rows.forEach((row, line) => {
          const center = top + framePadding + (line + 0.5) * codeStep
          items.push({ ...row, y: center + row.y })
        })
        index = bodyStart + rows.length
        y = bottom + headerStep + headerGap
      }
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
