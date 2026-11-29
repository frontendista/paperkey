import { openSheet } from './open-sheet'
import { expect, test, type Page } from '@playwright/test'
import { getDocument, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { iconURL, interceptExternal } from './favicon-provider'

test.use({ locale: 'en-US', timezoneId: 'Europe/Prague' })

async function addAccount(page: Page, service: string, identifier: string, codes: string[]) {
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill(service)
  await page.getByRole('textbox', { name: 'Account identifier' }).fill(identifier)
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill(codes.join('\n'))
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
}

async function downloadPdf(page: Page, triggerName = 'More print options', itemName = 'Download PDF', filename = 'recovery-codes.pdf') {
  await page.getByRole('button', { name: triggerName, exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: itemName, exact: true }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe(filename)
  const stream = await file.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function renderPage(doc: PDFDocumentProxy, page: PDFPageProxy, zoom: number) {
  const viewport = page.getViewport({ scale: zoom })
  const factory = doc.canvasFactory as {
    create(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }
  }
  const { canvas, context } = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height))
  await page.render({ canvas, viewport }).promise
  return { context, viewport }
}

// A broken font subset can extract as correct text while printing blank glyphs.
async function checkPrintedGlyphs(doc: PDFDocumentProxy, page: PDFPageProxy, code: TextItem) {
  const zoom = 2
  const { context, viewport } = await renderPage(doc, page, zoom)
  const [left, baseline] = viewport.convertToViewportPoint(code.transform[4], code.transform[5])
  const cell = zoom * code.width / code.str.length
  for (let i = 0; i < code.str.length; i++) {
    const pixels = context.getImageData(Math.ceil(left + i * cell) + 1, Math.floor(baseline - zoom * code.height),
      Math.floor(cell) - 2, Math.ceil(zoom * code.height * 1.2)).data
    expect(pixels.some((value, index) => index % 4 === 0 && value < 120), `Printed glyph ${code.str[i]}`).toBe(true)
  }
}

async function readPdf(bytes: Buffer, printedCode?: string) {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
  try {
    const doc = await task.promise
    const pages: string[][] = []
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number)
      expect(Math.abs(page.view[2] - 595.28)).toBeLessThan(1)
      expect(Math.abs(page.view[3] - 841.89)).toBeLessThan(1)
      const text = await page.getTextContent({ disableNormalization: true })
      pages.push(text.items.flatMap(item => 'str' in item ? [item.str] : []))
      if (printedCode && number === 1) {
        const item = text.items.find((item): item is TextItem => 'str' in item && item.str === printedCode)
        expect(item).toBeDefined()
        await checkPrintedGlyphs(doc, page, item!)
      }
    }
    return pages
  } finally {
    await task.destroy()
  }
}

function svgBounds(nodes: Element[]) {
  return nodes.map(node => {
    const { x, y, width, height } = (node as SVGGraphicsElement).getBBox()
    return { x, y, width, height }
  })
}

test('prints a labeled single value at full width alongside backup codes in the preview and PDF', async ({ page }) => {
  await openSheet(page)
  await addAccount(page, 'GitHub', '', ['0001-0002', '0003-0004'])
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('1Password')
  await page.getByRole('radio', { name: 'Code', exact: true }).click()
  await page.getByRole('textbox', { name: 'Label', exact: true }).fill('Secret Key')
  const value = '0aB-59='.repeat(45)
  await page.getByRole('textbox', { name: 'Value', exact: true }).fill(value)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  const sheet = page.getByRole('group', { name: 'Recovery sheet, Page 1 / 1', exact: true })
  const rows = sheet.locator('text').filter({ hasText: /^[0aB59=-]+$/ })
  let borderBottom = 0
  for (const media of ['screen', 'print'] as const) {
    await page.emulateMedia({ media })
    await expect(sheet.locator('rect')).toHaveCount(2)
    expect(await rows.count()).toBeGreaterThan(1)
    expect((await rows.allTextContents()).join('')).toBe(value)
    const edges = await sheet.locator('line[stroke-dasharray]').evaluateAll(lines => lines.map(node => {
      const line = node as SVGLineElement
      return { x1: line.x1.baseVal.value, x2: line.x2.baseVal.value, y1: line.y1.baseVal.value, y2: line.y2.baseVal.value }
    }))
    const top = Math.min(...edges.map(edge => edge.y1))
    const bottom = Math.max(...edges.map(edge => edge.y2))
    borderBottom = bottom
    const [beforeLabel, afterLabel] = edges.filter(edge => edge.y1 === top && edge.y2 === top)
    const [label] = await sheet.getByText('Secret Key').evaluateAll(svgBounds)
    expect(beforeLabel.x1).toBe(36)
    expect(beforeLabel.x2).toBeLessThan(label.x)
    expect(afterLabel.x1).toBeGreaterThan(label.x + label.width)
    expect(afterLabel.x2).toBeCloseTo(595.28 - 36, 2)
    expect(Math.abs(label.y + label.height / 2 - top)).toBeLessThan(2)
    const boxes = await rows.evaluateAll(svgBounds)
    const textCenter = (boxes[0].y + boxes.at(-1)!.y + boxes.at(-1)!.height) / 2
    expect(Math.abs(textCenter - (top + bottom) / 2)).toBeLessThan(2)
    for (const box of boxes) expect(box.x + box.width / 2).toBeCloseTo(595.28 / 2, 1)
    for (const row of await rows.all()) {
      await expect(row).toHaveAttribute('font-size', '12')
    }
  }
  await page.emulateMedia({ media: 'screen' })
  const bytes = await downloadPdf(page, 'More print options', 'Download PDF', 'recovery-sheet.pdf')
  const [pdf] = await readPdf(bytes)
  expect(pdf).toEqual(expect.arrayContaining(['GitHub', '0001-0002', '0003-0004', '1Password', 'Secret Key']))
  expect(pdf.filter(text => /^[0aB59=-]+$/.test(text)).join('')).toBe(value)
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
  try {
    const doc = await task.promise
    const scale = 4
    const { context } = await renderPage(doc, await doc.getPage(1), scale)
    const { data } = context.getImageData(36 * scale, Math.round(borderBottom * scale), 14 * scale, 1)
    const ink = (x: number) => data[x * scale * 4]
    expect(ink(2)).toBeLessThan(200)
    expect(ink(5)).toBeGreaterThan(245)
    expect(ink(9)).toBeLessThan(200)
  } finally {
    await task.destroy()
  }
})

test('counts backup codes and single codes separately in English and Czech', async ({ page }) => {
  await openSheet(page)
  await addAccount(page, 'GitHub', '', ['1', '2', '3', '4', '5'])
  await addAccount(page, 'Google', '', ['6', '7', '8', '9'])
  for (const name of ['Proton', '1Password']) {
    await page.getByRole('combobox', { name: 'Service name', exact: true }).fill(name)
    await page.getByRole('radio', { name: 'Code', exact: true }).click()
    await page.getByRole('textbox', { name: 'Value', exact: true }).fill('EXAMPLE-KEY')
    await page.getByRole('button', { name: 'Add account', exact: true }).click()
  }
  const preview = page.getByRole('region', { name: 'Sheet preview' })
  await expect(preview.getByText('9 backup codes', { exact: true })).toBeVisible()
  await expect(preview.getByText('2 codes', { exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const czechPreview = page.getByRole('region', { name: 'Náhled listu' })
  await expect(czechPreview.getByText('9 záložních kódů', { exact: true })).toBeVisible()
  await expect(czechPreview.getByText('2 kódy', { exact: true })).toBeVisible()
})

test('keeps an unlabeled code centered in a complete frame on every printed page', async ({ page }) => {
  await openSheet(page)
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Offline archive')
  await page.getByRole('radio', { name: 'Code', exact: true }).click()
  const value = 'ABC-019'.repeat(850)
  await page.getByRole('textbox', { name: 'Value', exact: true }).fill(value)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.emulateMedia({ media: 'print' })
  const sheets = page.getByRole('group', { name: /Recovery sheet, Page/ })
  expect(await sheets.count()).toBeGreaterThan(1)
  const printed = []
  for (const sheet of await sheets.all()) {
    await expect(sheet.locator('line[stroke-dasharray]')).toHaveCount(4)
    const edges = await sheet.locator('line[stroke-dasharray]').evaluateAll(svgBounds)
    const horizontal = edges.filter(box => box.height === 0)
    expect(horizontal).toHaveLength(2)
    for (const edge of horizontal) {
      expect(edge.x).toBe(36)
      expect(edge.width).toBeCloseTo(595.28 - 72, 2)
      expect(edge.y).toBeLessThan(791)
    }
    const rows = sheet.locator('text').filter({ hasText: /^[ABC019-]+$/ })
    for (const box of await rows.evaluateAll(svgBounds)) expect(box.x + box.width / 2).toBeCloseTo(595.28 / 2, 1)
    printed.push(...await rows.allTextContents())
  }
  expect(printed.join('')).toBe(value)
})

test('opens print options by keyboard, returns focus on Escape and keeps Print primary after a PDF download', async ({ page }) => {
  await openSheet(page)
  await addAccount(page, 'Keyboard test', 'user@example.test', ['TEST-0001'])
  const print = page.getByRole('button', { name: 'Print', exact: true })
  const options = page.getByRole('button', { name: 'More print options', exact: true })
  const menu = page.getByRole('menu')
  const pdf = menu.getByRole('menuitem', { name: 'Download PDF', exact: true })
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printCalled = 'yes' } })

  await expect(page.getByRole('button', { name: 'Download PDF', exact: true })).toHaveCount(0)
  await print.press('Tab')
  await expect(options).toBeFocused()
  await expect(options).toHaveAttribute('aria-haspopup', 'menu')
  await page.keyboard.press('ArrowDown')
  await expect(options).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('menuitem')).toHaveCount(1)
  await expect(pdf).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(options).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(pdf).toBeFocused()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(file.suggestedFilename()).toBe('recovery-codes.pdf')
  await expect(menu).toBeHidden()
  await expect(options).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('html')).not.toHaveAttribute('data-print-called', 'yes')
  await print.click()
  await expect(page.locator('html')).toHaveAttribute('data-print-called', 'yes')
})

test('fits eight ten-code accounts on a single A4 sheet with four 12 pt columns', async ({ page }) => {
  await openSheet(page)
  const codes: string[] = []
  for (let account = 1; account <= 8; account++) {
    const values = Array.from({ length: 10 }, (_, i) => `Ex${account}-${String(i).padStart(4, '0')}`)
    await addAccount(page, `Test service ${account}`, `user${account}@example.test`, values)
    codes.push(...values)
  }
  const preview = page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
  await expect(preview).toBeVisible()
  const service = preview.getByText('Test service 1', { exact: true })
  const account = preview.getByText('(user1@example.test)', { exact: true })
  await expect(service).toHaveAttribute('font-size', '12')
  await expect(service).toHaveAttribute('font-weight', '700')
  await expect(account).toHaveAttribute('font-size', '12')
  await expect(account).toHaveAttribute('font-weight', '400')
  await expect(account).toHaveAttribute('y', (await service.getAttribute('y'))!)
  const serviceEnd = await service.evaluate(node => {
    const { x, width } = (node as SVGTextElement).getBBox()
    return x + width
  })
  expect(Number(await account.getAttribute('x'))).toBeCloseTo(serviceEnd, 0)
  expect(await account.textContent()).toBe(' (user1@example.test)')
  await expect(preview.locator('rect')).toHaveCount(80)
  const firstRow = await preview.locator('text').evaluateAll(nodes =>
    nodes.filter(node => /^Ex1-000[0-3]$/.test(node.textContent ?? '')).map(node =>
      [node.getAttribute('x'), node.getAttribute('y'), node.getAttribute('font-size')]))
  expect(new Set(firstRow.map(([x]) => x)).size).toBe(4)
  expect(new Set(firstRow.map(([, y]) => y)).size).toBe(1)
  expect(firstRow.every(([, , size]) => size === '12')).toBe(true)

  const pdf = await readPdf(await downloadPdf(page))
  expect(pdf).toHaveLength(1)
  expect(pdf[0].filter(text => codes.includes(text))).toEqual(codes)
})

async function checkFaviconInOutput(page: Page, service: string, identifier?: string) {
  const sheet = page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
  const icon = sheet.locator('image')
  await expect(icon).toHaveAttribute('href', /^data:image\/png;base64,/)
  const bounds = await icon.evaluate(node => {
    const { x, y, width, height } = (node as SVGImageElement).getBBox()
    return { x, y, width, height }
  })
  const nameX = Number(await sheet.getByText(service, { exact: true }).getAttribute('x'))
  expect(bounds.x + bounds.width).toBeLessThan(nameX)
  const download = await downloadPdf(page)
  await page.emulateMedia({ media: 'print' })
  const printed = await page.pdf({ preferCSSPageSize: true })

  for (const bytes of [download, printed]) {
    const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
    try {
      const doc = await task.promise
      const pdfPage = await doc.getPage(1)
      const { items } = await pdfPage.getTextContent()
      const text = items.filter((item): item is TextItem => 'str' in item)
      const title = text.find(item => item.str === service)
      expect(title).toBeDefined()
      expect(title!.height).toBeCloseTo(12, 1)
      if (identifier) {
        const account = text.find(item => item.str.trim() === `(${identifier})`)
        expect(account).toBeDefined()
        expect(account!.fontName).not.toBe(title!.fontName)
        expect(account!.height).toBeCloseTo(12, 1)
        expect(account!.transform[5]).toBeCloseTo(title!.transform[5], 1)
      } else {
        expect(text.map(item => item.str).join('')).not.toContain('()')
      }
      const scale = 3
      const { context } = await renderPage(doc, pdfPage, scale)
      const { data } = context.getImageData(Math.round(bounds.x * scale), Math.round(bounds.y * scale),
        Math.round(bounds.width * scale), Math.round(bounds.height * scale))
      let colored = 0
      for (let i = 0; i < data.length; i += 4) {
        const [red, green, blue] = data.subarray(i, i + 3)
        if (Math.max(red, green, blue) - Math.min(red, green, blue) > 60) colored++
      }
      expect(colored).toBeGreaterThan(50)
    } finally {
      await task.destroy()
    }
  }
}

test('renders the service favicon beside its name in the preview and both PDFs', async ({ page }) => {
  await openSheet(page)
  await addAccount(page, 'Google', '', ['PRINT-1234'])
  await checkFaviconInOutput(page, 'Google')
})

test('renders the cached custom favicon in the downloaded PDF and the browser printout', async ({ page, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!)
  await openSheet(page)
  const host = 'print.paperkey-demo.com'
  await addAccount(page, host, 'demo@example.test', ['PRINT-5678'])
  await checkFaviconInOutput(page, host, 'demo@example.test')
  expect(requests).toEqual([iconURL(host)])
})

test('prints every page, repeats account headers and keeps long codes complete', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T23:30:00Z'))
  await openSheet(page)
  const service = 'Synthetic archive'
  const account = 'archive-test@example.test'
  const usual = Array.from({ length: 180 }, (_, i) => `QA-${String(i).padStart(5, '0')}`)
  const longCode = 'L8+=Z'.repeat(1200) + 'STOP'
  await addAccount(page, service, account, [...usual, longCode])

  const next = page.getByRole('button', { name: 'Next page' })
  await next.click()
  await expect(page.getByRole('group', { name: /Recovery codes, Page 2/ })).toContainText(service)
  const downloaded = await readPdf(await downloadPdf(page))
  await page.getByRole('button', { name: 'More print options', exact: true }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(menu).toBeHidden()
  const print = page.getByRole('group', { name: /Recovery codes, Page/ })
  await expect(print).toHaveCount(downloaded.length)
  await page.emulateMedia({ media: 'screen' })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Enlarge preview' }).click()
  await expect(page.getByRole('dialog', { name: 'Sheet preview' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('dialog', { includeHidden: true })).toBeHidden()
  const native = await readPdf(await page.pdf({ preferCSSPageSize: true }))
  expect(native.length).toBe(downloaded.length)
  expect(native.length).toBeGreaterThan(2)

  for (const pdf of [native, downloaded]) {
    expect(pdf.flat().filter(value => usual.includes(value))).toEqual(usual)
    expect(pdf.flat().filter(value => /^[L8+=ZSTOP]+$/.test(value)).join('')).toBe(longCode)
    for (const [index, values] of pdf.entries()) {
      expect(values.join('')).toContain(`${service} (${account})`)
      expect(values.join('')).toContain('Generated 29 November 2026 at 00:30')
      expect(values.join('')).toContain(`Page ${index + 1} / ${pdf.length}`)
      for (const heading of ['Recovery codes', 'CONFIDENTIAL', 'SERVICE', 'ACCOUNT']) {
        expect(values.join('')).not.toContain(heading)
      }
      if (index > 0) expect(values).toContain('CONTINUED')
      expect(values).not.toContain('Add account')
    }
  }
})

test('gives wider codes three columns, two columns or a full row', async ({ page }) => {
  await openSheet(page)
  const groups = [
    ['A'.repeat(18), 'B'.repeat(18), 'C'.repeat(18)],
    ['D'.repeat(27), 'E'.repeat(27)],
    ['F'.repeat(55)],
  ]
  await addAccount(page, 'Mixed widths', 'test@example.test', groups.flat())
  const sheet = page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
  const baselines = []
  for (const group of groups) {
    const rows = await Promise.all(group.map(value => sheet.getByText(value, { exact: true }).getAttribute('y')))
    expect(new Set(rows).size).toBe(1)
    baselines.push(rows[0])
  }
  expect(new Set(baselines).size).toBe(3)
})

test('downloads Czech and mixed-script text using only local assets', async ({ page, context, baseURL }) => {
  const unexpected: string[] = []
  const marker = 'private-output-fixture'
  await context.route('**/*', async route => {
    const request = route.request()
    if (new URL(request.url()).origin !== new URL(baseURL!).origin ||
        request.method() !== 'GET' || request.url().includes(marker) || request.postData()?.includes(marker)) {
      unexpected.push(request.method())
      await route.abort()
    } else await route.continue()
  })
  await page.clock.install({ time: new Date('2026-11-28T22:59:00Z') })
  await openSheet(page)
  const codes = ['QA-ŘÍŠE', 'qwerty-DEMO-23', '日本語-試験', 'Δοκιμή-512', 'Код-204', 'A  0-lI']
  await addAccount(page, 'Příliš žluťoučký', marker, codes)
  await expect(page.getByRole('group', { name: 'Recovery codes, Page 1 / 1' })).toContainText('Generated 28 November 2026 at 23:59')
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const preview = page.getByRole('group', { name: 'Záložní kódy, Strana 1 / 1' })
  await expect(preview).toContainText('Vygenerováno 28. listopadu 2026 v 23:59')
  await page.clock.fastForward(60_000)
  const footer = 'Vygenerováno 29. listopadu 2026 v 0:00'
  await expect(preview).toContainText(footer)
  const previewText = await preview.locator('text').allTextContents()
  expect(previewText).toEqual(['Příliš žluťoučký', ` (${marker})`, ...codes, footer, 'Strana 1 / 1'])
  const [pdf] = await readPdf(await downloadPdf(page, 'Další možnosti tisku', 'Stáhnout PDF', 'zalozni-kody.pdf'), 'qwerty-DEMO-23')
  expect(pdf.join('')).toContain(`Příliš žluťoučký (${marker})`)
  expect(pdf).toEqual(expect.arrayContaining([...codes.slice(0, 5), footer]))
  for (const heading of ['Záložní kódy', 'DŮVĚRNÉ', 'SLUŽBA', 'ÚČET']) {
    expect(pdf.join('')).not.toContain(heading)
  }
  expect(pdf.join('')).toContain('Strana 1 / 1')
  expect(unexpected).toEqual([])
})

test('wraps long labels and codes within the A4 preview on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await openSheet(page)
  const service = 'Ukázka'.repeat(20)
  const account = 'account-segment-'.repeat(13) + '@example.test'
  const code = 'XY42-Z9'.repeat(35)
  await addAccount(page, service, account, [code, 'Last-1234'])
  await page.getByRole('radio', { name: 'Preview', exact: true }).click()
  const sheet = page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
  const text = (await sheet.locator('text').allTextContents()).join('')
  expect(text).toContain(service)
  expect(text).toContain(`(${account})`)
  expect(text).toContain(code)
  const size = await sheet.boundingBox()
  expect(size!.width / size!.height).toBeCloseTo(210 / 297, 2)
  expect(size!.width).toBeLessThanOrEqual(360)
  const outside = await sheet.locator('text').evaluateAll(nodes => nodes.some(node => {
    const box = (node as SVGTextElement).getBBox()
    return box.x < 34 || box.x + box.width > 561 || box.y < 15 || box.y + box.height > 823
  }))
  expect(outside).toBe(false)
  await expect(sheet.locator('rect')).toHaveCount(2)
})
