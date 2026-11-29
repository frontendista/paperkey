import { openSheet } from './open-sheet'
import { mkdir, writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PDFDocument, PDFHexString, PDFName, PDFString, beginText, endText, moveText, setFontAndSize, showText } from 'pdf-lib'

test.use({ locale: 'en-US' })

async function upload(page: Page, name: string, buffer: Buffer) {
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /^choose (a|another) file$/i }).click()
  await (await picker).setFiles({
    name,
    mimeType: name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.png') ? 'image/png' : 'text/plain',
    buffer,
  })
}

test('previews desktop file types before drop, including files with a hidden name', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Desktop file drag emulation uses the Chromium protocol.')
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('existing-0001')
  const box = (await codes.boundingBox())!
  const session = await page.context().newCDPSession(page)
  await mkdir(testInfo.outputDir, { recursive: true })
  for (const [filename, message] of [
    ['codes.txt', 'Drop to add codes'],
    ['photo.png', 'Unsupported file type'],
    ['unknown.unknown', 'Drop to check the file type'],
  ]) {
    const path = testInfo.outputPath(filename)
    await writeFile(path, 'sample')
    const drag = { x: box.x + 10, y: box.y + 10, data: { files: [path], items: [], dragOperationsMask: 1 } }
    await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragEnter' })
    await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver' })
    await expect(page.getByText(message)).toBeVisible()
    await expect(codes).toHaveValue('existing-0001')
    await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver', y: box.y - 10 })
    await expect(page.getByText(message)).toBeHidden()
    await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragCancel', y: box.y - 10 })
  }
})

test('appends dropped files in order and keeps the draft on a mixed drop', async ({ page }) => {
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('existing-0001')
  await expect(page.getByRole('tablist')).toHaveCount(0)
  const first = { name: 'first.txt', mimeType: 'text/plain', buffer: Buffer.from('first-0002') }
  await codes.drop({ files: [first, { name: 'image.png', mimeType: 'image/png', buffer: Buffer.from('image') }] })
  await expect(page.getByRole('alert')).toContainText(/TXT.*PDF/)
  await expect(codes).toHaveValue('existing-0001')
  await codes.drop({ files: [first, { name: 'second.txt', mimeType: 'text/plain', buffer: Buffer.from('second-0003') }] })
  await expect(codes).toHaveValue('existing-0001\nfirst-0002\nsecond-0003')
  await expect(codes).toBeFocused()
  await expect(page.getByText('Drop to add codes')).toBeHidden()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('opens the file picker by keyboard from the text area', async ({ page }) => {
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('typed-0001')
  await codes.press('Tab')
  const browse = page.getByRole('button', { name: /^choose (a|another) file$/i })
  await expect(page.locator('#codes-hint').getByRole('button')).toHaveText('choose a file')
  await expect(browse).toHaveCSS('text-decoration-line', 'underline')
  await expect(browse).toBeFocused()
  const picker = page.waitForEvent('filechooser')
  await browse.press('Enter')
  await (await picker).setFiles({ name: 'codes.txt', mimeType: 'text/plain', buffer: Buffer.from('picked-0002') })
  await expect(codes).toBeFocused()
  await expect(codes).toHaveValue('typed-0001\npicked-0002')
  await expect(browse).toHaveText('Choose another file')
})

test('imports a numbered TXT list and keeps the editable original characters', async ({ page, context }) => {
  const requests: string[] = []
  context.on('request', request => requests.push(request.url()))
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Example provider')
  await page.getByRole('textbox', { name: 'Account identifier' }).fill('user@example.test')
  const rows = [
    'GitHub recovery codes',
    'Account: user@example.test',
    '1. 0001 2034    2. x!02-.:?',
    '3) a#/b,0;9_~',
    'AB-000012\tXY-003491',
    '0033ABCD    00004444',
    '0044EFGH    00005555',
    'ABC123  000123',
    '0001  0002',
    '  words   with  spaces  ',
    'Case-é/e\u0301',
    'Case-é/e\u0301',
    'Date generated: 2024-01-02',
  ]
  await upload(page, 'synthetic.TXT', Buffer.from('\ufeff' + rows.join('\r\n'), 'utf16le'))
  const expected = ['0001 2034', 'x!02-.:?', 'a#/b,0;9_~', 'AB-000012', 'XY-003491',
    '0033ABCD', '00004444', '0044EFGH', '00005555', 'ABC123  000123',
    '0001  0002', '  words   with  spaces  ', 'Case-é/e\u0301', 'Case-é/e\u0301']
  await expect(codes).toHaveValue(expected.join('\n'))
  expect(requests.filter(url => /pdfjs-dist|pdf\.worker/.test(url))).toEqual([])
  await codes.fill(expected.join('\n') + '\nextra-0001')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('button', { name: 'Edit Example provider' }).click()
  await expect(codes).toHaveValue(expected.join('\n') + '\nextra-0001')
})

test('reads multiple PDF pages locally and keeps spaces inside drawn text', async ({ page, context, baseURL }) => {
  const outside: string[] = []
  const uploads: string[] = []
  const localMaps: string[] = []
  await context.route('**/*', route => {
    const request = route.request()
    if (request.url().includes('.bcmap')) localMaps.push(request.url())
    if (request.method() !== 'GET') uploads.push(request.url())
    if (new URL(request.url()).origin === new URL(baseURL!).origin) return route.continue()
    outside.push(request.url())
    return route.abort()
  })
  const doc = await PDFDocument.create()
  const first = doc.addPage()
  first.drawText('Google backup codes', { x: 35, y: 600, size: 12 })
  first.drawText('1. 0001 2034', { x: 35, y: 570, size: 12 })
  first.drawText('2. x!02-.:?', { x: 260, y: 570, size: 12 })
  first.drawText('  a   b  ', { x: 35, y: 540, size: 12 })
  const second = doc.addPage()
  second.drawText('AB-000012', { x: 35, y: 600, size: 12 })
  second.drawText('XY-003491', { x: 260, y: 600, size: 12 })
  // This Shift-JIS text needs the bundled Adobe character map.
  const face = doc.context.register(doc.context.obj({
    Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'HeiseiMin-W3',
    CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Japan1'), Supplement: 2 },
  }))
  const font = doc.context.register(doc.context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'HeiseiMin-W3',
    Encoding: '90ms-RKSJ-H', DescendantFonts: [face],
  }))
  const third = doc.addPage()
  third.node.setFontDictionary(PDFName.of('Example'), font)
  third.pushOperators(beginText(), setFontAndSize('Example', 12), moveText(35, 600),
    showText(PDFHexString.of('303030312d82a0')), endText())
  await openSheet(page)
  await upload(page, 'synthetic.pdf', Buffer.from(await doc.save()))
  await expect(page.getByRole('textbox', { name: 'Recovery codes' }))
    .toHaveValue('0001 2034\nx!02-.:?\n  a   b  \nAB-000012\nXY-003491\n0001-あ')
  expect(outside).toEqual([])
  expect(uploads).toEqual([])
  expect(localMaps.some(url => url.includes('90ms-RKSJ-H'))).toBe(true)
})

test('explains invalid files and keeps the current draft', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 })
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('draft-00001')
  const chooseFile = page.getByRole('button', { name: /^choose (a|another) file$/i })
  const alert = page.getByRole('alert')
  await upload(page, 'empty.txt', Buffer.from('GitHub recovery codes\r\n'))
  await expect(alert).toContainText('contains no recovery codes')
  await expect(chooseFile).toBeInViewport({ ratio: 1 })
  await upload(page, 'broken.txt', Buffer.from([0xff, 0xc0, 0x00]))
  await expect(alert).toContainText('could not be decoded')
  await expect(chooseFile).toHaveAccessibleDescription(/could not be decoded/)
  await expect(chooseFile).toBeInViewport({ ratio: 1 })
  const doc = await PDFDocument.create()
  doc.addPage().drawText('synthetic-123')
  const bytes = Buffer.from(await doc.save())
  await upload(page, 'truncated.pdf', bytes.subarray(0, -12))
  await expect(alert).toContainText('could not be decoded')
  await upload(page, 'large.txt', Buffer.alloc(5 * 1024 * 1024 + 1))
  await expect(alert).toContainText('too large')
  await upload(page, 'picture.png', Buffer.from('synthetic'))
  await expect(alert).toContainText(/TXT.*PDF/i)
  await expect(codes).toHaveValue('draft-00001')
})

test('detects a scanned page after a text page and localizes the error', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage().drawText('first-page-0001')
  const pixel = await doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=')
  doc.addPage().drawImage(pixel, { x: 0, y: 0, width: 100, height: 100 })
  await openSheet(page)
  await upload(page, 'scan.pdf', Buffer.from(await doc.save()))
  await expect(page.getByRole('alert')).toContainText('no readable text')
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await expect(page.getByRole('alert')).toContainText('neobsahuje čitelný text')
  const retry = page.getByRole('button', { name: 'Vyberte jiný soubor' })
  await retry.focus()
  const picker = page.waitForEvent('filechooser')
  await retry.press('Space')
  await (await picker).setFiles({ name: 'kody.txt', mimeType: 'text/plain', buffer: Buffer.from('CZ-0001') })
  await expect(page.getByRole('textbox', { name: 'Záložní kódy' })).toHaveValue('CZ-0001')
})

test('identifies a password-protected PDF', async ({ page }) => {
  // A blank PDF with the standard revision 2 password verifier for the
  // synthetic passwords "fixture-user" and "fixture-owner". It has no streams
  // or metadata strings that require encryption.
  const doc = await PDFDocument.create({ updateMetadata: false })
  doc.addPage()
  const id = PDFHexString.of('000102030405060708090a0b0c0d0e0f')
  doc.context.trailerInfo.ID = doc.context.obj([id, id])
  doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({
    Filter: 'Standard', V: 1, R: 2, P: -4,
    O: PDFHexString.of('b808eec1af4f505d267712f756ae10835a6150f5a117296d549b2d07ec2d2c00'),
    U: PDFHexString.of('e1cc5f22d94c24999b7dc64e1db94e5d4cecaa9a0db5177893392ab31e77f8ac'),
  }))
  await openSheet(page)
  await upload(page, 'locked.pdf', Buffer.from(await doc.save({ useObjectStreams: false })))
  await expect(page.getByRole('alert')).toContainText('requires a password')
})

test('rejects PDFs over the page limit', async ({ page }) => {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 101; i++) doc.addPage()
  await openSheet(page)
  await upload(page, 'many-pages.pdf', Buffer.from(await doc.save()))
  await expect(page.getByRole('alert')).toContainText('too large')
})

test('limits extracted PDF text even when the file compresses well', async ({ page }) => {
  const doc = await PDFDocument.create()
  const sheet = doc.addPage([2000, 2000])
  const text = '0001-2345 '.repeat(100)
  for (let i = 0; i < 501; i++) sheet.drawText(text, { x: 20, y: 1800 - 3 * i, size: 2 })
  const buffer = Buffer.from(await doc.save())
  expect(buffer.length).toBeLessThan(5 * 1024 * 1024)
  await openSheet(page)
  await upload(page, 'compressed.pdf', buffer)
  await expect(page.getByRole('alert')).toContainText('too large')
})
