import { openSheet, testPassphrase } from './open-sheet'
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectFixturePixels, fixturePng, iconURL, interceptExternal } from './favicon-provider'

test.use({ locale: 'en-US' })

const phrase = '  Žlutý moon / TEST phrase  '
const service = (page: Page) => page.getByRole('combobox', { name: 'Service name', exact: true })
const codes = (page: Page) => page.getByRole('textbox', { name: 'Recovery codes' })
const accountList = (page: Page) => page.getByRole('region', { name: 'Accounts on sheet' }).getByRole('listitem')

async function addAccount(page: Page, name: string, text: string) {
  await service(page).fill(name)
  await codes(page).fill(text)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
}

const backupMenu = (page: Page) => page.getByRole('button', { name: 'Backups', exact: true })

async function openImport(page: Page) {
  const name = 'Import backup'
  await backupMenu(page).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
  return page.getByRole('dialog', { name, exact: true })
}

for (const [platform, modifier] of [['MacIntel', 'Meta'], ['Win32', 'Control']]) {
  test(`downloads an encrypted backup with ${modifier}+S from the editor and the backup menu`, async ({ page }) => {
    await page.addInitScript(platform => {
      Object.defineProperty(navigator, 'platform', { value: platform })
      Object.defineProperty(navigator, 'userAgent', { value: `Mozilla/5.0 (${platform})` })
    }, platform)
    await openSheet(page)
    const shortcut = `${modifier}+s`
    const downloads: string[] = []
    page.on('download', file => downloads.push(file.suggestedFilename()))
    await backupMenu(page).hover()
    const hint = modifier === 'Meta' ? '⌘S' : 'Ctrl+S'
    await expect(page.getByRole('tooltip')).toContainText(hint)
    await expect(page.getByRole('tooltip')).toContainText('to export')
    await expect(codes(page)).toBeEditable()
    await codes(page).press(shortcut)
    expect(downloads).toEqual([])

    await codes(page).fill('EXAMPLE-DRAFT')
    await Promise.all([page.waitForEvent('download'), codes(page).press(shortcut)])
    await expect(codes(page)).toBeFocused()
    await expect(page.getByRole('dialog')).toBeHidden()

    await backupMenu(page).click()
    const item = page.getByRole('menuitem', { name: 'Export backup', exact: true })
    await expect(item).toHaveAttribute('aria-keyshortcuts', `${modifier}+S`)
    await expect(item.locator('[data-slot="menu-shortcut"]')).toContainText(hint)
    await Promise.all([page.waitForEvent('download'), item.press(shortcut)])
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(page.getByRole('dialog')).toBeHidden()

    const restore = await openImport(page)
    await restore.getByLabel('Passphrase', { exact: true }).press(shortcut)
    await expect(restore).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Delete sheet', exact: true }).click()
    const confirmation = page.getByRole('alertdialog')
    await confirmation.getByRole('button', { name: 'Cancel' }).press(shortcut)
    await expect(confirmation).toBeVisible()
    expect(downloads).toEqual(['paperkey-backup.paperkey', 'paperkey-backup.paperkey'])
  })
}

async function exportBackup(page: Page) {
  await backupMenu(page).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export backup', exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toBe('paperkey-backup.paperkey')
  await expect(page.getByRole('dialog')).toBeHidden()
  return readFile((await download.path())!)
}

function file(buffer: Buffer) {
  return { name: 'test.paperkey', mimeType: 'application/octet-stream', buffer }
}

async function pickBackup(trigger: Locator, backup: ReturnType<typeof file>) {
  const choosing = trigger.page().waitForEvent('filechooser')
  await trigger.press('Enter')
  await (await choosing).setFiles(backup)
}

function key(header: Buffer, password: string) {
  return pbkdf2Sync(password, header.subarray(12, 28), header.readUInt32BE(8), 32, 'sha256')
}

function encryptFixture(payload: Buffer, password = phrase) {
  const header = Buffer.concat([Buffer.from('PKEY'), Buffer.from([1, 1, 1, 1]), Buffer.alloc(4), randomBytes(28)])
  header.writeUInt32BE(600_000, 8)
  const cipher = createCipheriv('aes-256-gcm', key(header, password), header.subarray(28))
  cipher.setAAD(header)
  return Buffer.concat([header, cipher.update(payload), cipher.final(), cipher.getAuthTag()])
}

function decryptBackup(backup: Buffer, password: string) {
  const header = backup.subarray(0, 40)
  const decipher = createDecipheriv('aes-256-gcm', key(header, password), header.subarray(28))
  decipher.setAAD(header)
  decipher.setAuthTag(backup.subarray(-16))
  const payload = Buffer.concat([decipher.update(backup.subarray(40, -16)), decipher.final()])
  return JSON.parse(gunzipSync(payload).toString())
}

test('downloads a self-contained gzip backup and restores the exact sheet and edit in a new browser session', async ({ page, browser, baseURL }) => {
  await openSheet(page)
  await backupMenu(page).click()
  await expect(page.getByRole('menuitem', { name: 'Export backup' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Import backup' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await addAccount(page, 'Účet dvě', '0012\n0012')
  await addAccount(page, 'Test one', ' 00-01 \n00-02')
  await page.getByRole('button', { name: 'Reorder Test one' })
    .dragTo(page.getByRole('button', { name: 'Reorder Účet dvě' }), { steps: 8 })
  await expect(accountList(page).first()).toContainText('Test one')
  await page.getByRole('button', { name: 'Edit Účet dvě' }).click()
  await page.getByRole('textbox', { name: 'Account identifier' }).fill('draft@example.invalid')
  await codes(page).fill('pending\n')
  const backup = await exportBackup(page)
  const second = await exportBackup(page)
  expect(backup.subarray(0, 4).toString()).toBe('PKEY')
  expect([...backup.subarray(4, 8)]).toEqual([1, 1, 1, 1])
  expect(backup.readUInt32BE(8)).toBe(600_000)
  const salt = await page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2')!.split('.')[0])
  expect(backup.subarray(12, 28)).toEqual(Buffer.from(salt, 'base64'))
  expect(second.subarray(12, 28)).toEqual(backup.subarray(12, 28))
  expect(second.subarray(28, 40)).not.toEqual(backup.subarray(28, 40))
  for (const secret of [testPassphrase, '00-01', 'draft@example.invalid']) expect(backup.includes(secret)).toBe(false)
  const { accounts, draft } = decryptBackup(backup, testPassphrase)
  expect(accounts).toMatchObject([{ service: 'Test one', codes: [' 00-01 ', '00-02'] }, { service: 'Účet dvě', codes: ['0012', '0012'] }])
  expect(draft).toEqual({ service: 'Účet dvě', identifier: 'draft@example.invalid', text: 'pending\n', editingId: accounts[1].id })

  const fresh = await browser.newContext({ baseURL, locale: 'en-US' })
  try {
    const target = await fresh.newPage()
    await openSheet(target)
    await addAccount(target, 'Replace me', 'TEST-OLD')
    await service(target).fill('Old draft')
    const dialog = await openImport(target)
    await expect(dialog).toHaveAccessibleDescription(/replace all entries on this sheet/)
    await dialog.locator('input[type=file]').setInputFiles(file(backup))
    await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
    const replace = dialog.getByRole('button', { name: 'Replace sheet', exact: true })
    await expect(dialog.getByRole('heading', { name: 'Import backup' }).locator('.lucide-triangle-alert')).toBeVisible()
    await replace.click()
    await expect(dialog).toBeHidden()
    await expect(accountList(target)).toHaveCount(2)
    await expect(accountList(target).nth(0)).toContainText('Test one')
    await expect(accountList(target).nth(1)).toContainText('Účet dvě')
    await expect(codes(target)).toHaveValue('pending\n')
    await expect(target.getByRole('textbox', { name: 'Account identifier' })).toHaveValue('draft@example.invalid')
    const peer = await fresh.newPage()
    await openSheet(peer)
    await expect(peer.getByRole('heading', { name: 'Edit account' })).toBeVisible()
    await expect(codes(peer)).toHaveValue('pending\n')
    await peer.getByRole('button', { name: 'Save changes' }).click()
    await expect(accountList(target)).toHaveCount(2)
    await expect(accountList(target).nth(1)).toContainText('draft@example.invalid')
  } finally {
    await fresh.close()
  }
})

test('restores a single value and an unfinished edit from the session and an encrypted backup', async ({ page, browser, baseURL }) => {
  await openSheet(page)
  await service(page).fill('1Password')
  await page.getByRole('radio', { name: 'Code', exact: true }).click()
  await page.getByRole('textbox', { name: 'Label', exact: true }).fill('Secret Key')
  const value = '  TEST-99/02-ABcd  '
  await page.getByRole('textbox', { name: 'Value', exact: true }).fill(value)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('button', { name: 'Edit 1Password', exact: true }).click()
  await page.getByRole('textbox', { name: 'Label', exact: true }).fill('Edited label')
  await page.getByRole('textbox', { name: 'Value', exact: true }).fill(' draft  text ')
  await page.evaluate(() => navigator.locks.request('backup-code-printer.sheet.v1', () => {}))
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Value', exact: true })).toHaveValue(' draft  text ')
  const backup = await exportBackup(page)
  expect(backup.includes(value)).toBe(false)
  const fresh = await browser.newPage({ baseURL })
  try {
    await fresh.goto('/en')
    await pickBackup(fresh.getByRole('button', { name: 'Import backup' }), file(backup))
    const dialog = fresh.getByRole('dialog', { name: 'Import backup' })
    await expect(dialog).toHaveAccessibleDescription(/same passphrase will protect the imported sheet/)
    await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
    await dialog.getByRole('button', { name: 'Import backup' }).click()
    await expect(dialog).toBeHidden()
    await expect(fresh.getByRole('radio', { name: 'Code', exact: true })).toBeChecked()
    await expect(fresh.getByRole('textbox', { name: 'Label', exact: true })).toHaveValue('Edited label')
    await expect(fresh.getByRole('textbox', { name: 'Value', exact: true })).toHaveValue(' draft  text ')
    fresh.once('dialog', dialog => dialog.accept())
    await fresh.reload()
    const unlock = fresh.getByRole('dialog', { name: 'Unlock your sheet' })
    await unlock.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
    await unlock.getByRole('button', { name: 'Unlock sheet' }).click()
    await expect(fresh.getByRole('textbox', { name: 'Value', exact: true })).toHaveValue(' draft  text ')
    await fresh.getByRole('button', { name: 'Cancel', exact: true }).click()
    await fresh.getByRole('button', { name: 'Edit 1Password', exact: true }).click()
    await expect(fresh.getByRole('textbox', { name: 'Label', exact: true })).toHaveValue('Secret Key')
    await expect(fresh.getByRole('textbox', { name: 'Value', exact: true })).toHaveValue(value)
  } finally {
    await fresh.close()
  }
})

test('restores a custom favicon and website from an encrypted backup without contacting the provider', async ({ page, browser, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!)
  await openSheet(page)
  const host = 'archive.paperkey-demo.org'
  await service(page).fill('Family archive')
  await page.getByRole('textbox', { name: 'Website', exact: true }).fill(host)
  await codes(page).fill('ARCHIVE-0001')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  const icon = accountList(page).locator('img')
  await expect(icon).toHaveAttribute('src', /^data:image\/png;base64,/)
  const backup = await exportBackup(page)
  expect(requests).toEqual([iconURL(host)])

  const target = await browser.newPage({ baseURL, locale: 'en-US' })
  try {
    const restoreRequests = await interceptExternal(target, baseURL!, route => route.abort())
    await openSheet(target)
    const restoring = await openImport(target)
    await restoring.locator('input[type=file]').setInputFiles(file(backup))
    await restoring.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
    await restoring.getByRole('button', { name: 'Replace sheet' }).click()
    const restoredIcon = accountList(target).locator('img')
    await expect(restoredIcon).toHaveAttribute('src', /^data:image\/png;base64,/)
    const src = (await restoredIcon.getAttribute('src'))!
    await expectFixturePixels(target, src)
    const printedSheet = target.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
    await target.emulateMedia({ media: 'print' })
    await expect(printedSheet.locator('image')).toHaveAttribute('href', src)
    await target.emulateMedia({ media: 'screen' })
    await accountList(target).getByRole('button', { name: 'Edit Family archive' }).click()
    await expect(target.getByRole('textbox', { name: 'Website', exact: true })).toHaveValue(host)
    await expect(codes(target)).toHaveValue('ARCHIVE-0001')
    expect(restoreRequests).toEqual([])
  } finally {
    await target.close()
  }
})

test('rejects a wrong passphrase, corruption, invalid payloads and unsupported formats without changing the session', async ({ page, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!, route => route.abort())
  await openSheet(page)
  await service(page).fill('Original draft only')
  const valid = await exportBackup(page)
  await service(page).fill('Keep this draft on failure')
  const dialog = await openImport(page)
  const picker = dialog.locator('input[type=file]')
  const password = dialog.getByLabel('Passphrase', { exact: true })
  const replace = dialog.getByRole('button', { name: 'Replace sheet' })
  await picker.setInputFiles(file(valid))
  await password.fill('wrong')
  await replace.click()
  const locked = 'The passphrase is incorrect or the file is damaged.'
  await expect(dialog.getByRole('alert')).toHaveText(locked)
  const corrupt = Buffer.from(valid)
  corrupt[corrupt.length - 1] ^= 1
  const future = Buffer.from(valid)
  future[4] = 2
  const expensive = Buffer.from(valid)
  expensive.writeUInt32BE(0xffffffff, 8)
  const invalid = 'Choose a valid Paperkey backup file.'
  const badDraft = { accounts: [], draft: { service: '', identifier: '', text: '', editingId: 'absent' } }
  const wrongSize = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    return canvas.toDataURL('image/png')
  })
  const png = fixturePng()
  // Keep the real 32 × 32 PNG header and end marker, but omit the pixel data.
  const missingPixels = Buffer.concat([png.subarray(0, 33), png.subarray(-12)])
  const malformedFavicons = ['https://archive.paperkey-demo.org/icon.png', 'data:image/png;base64,' + missingPixels.toString('base64'), wrongSize]
  const damaged: [Buffer, string][] = [
    [corrupt, locked], [future, 'This version of Paperkey cannot read this backup format.'],
    [expensive, invalid], [valid.subarray(0, 18), invalid],
    [encryptFixture(gzipSync(JSON.stringify(badDraft)), testPassphrase), invalid],
    [encryptFixture(Buffer.from('not gzip'), testPassphrase), invalid],
    [encryptFixture(gzipSync(Buffer.alloc(16 * 1024 * 1024 + 1)), testPassphrase), 'The backup exceeds the 16 MiB limit for uncompressed data.'],
  ]
  for (const favicon of malformedFavicons) {
    const account = { id: 'one', service: 'Archive', identifier: '', codes: ['SAFE-1234'], website: 'archive.paperkey-demo.org', favicon }
    const draft = { service: '', identifier: '', text: '', editingId: null }
    damaged.push([encryptFixture(gzipSync(JSON.stringify({ accounts: [account], draft })), testPassphrase), invalid])
  }
  await password.fill(testPassphrase)
  for (const [bytes, message] of damaged) {
    await picker.setInputFiles(file(bytes))
    await replace.click()
    await expect(dialog.getByRole('alert')).toHaveText(message)
    await expect(page.locator('input[name=service]')).toHaveValue('Keep this draft on failure')
  }
  await picker.setInputFiles(file(valid))
  await replace.click()
  await expect(dialog).toBeHidden()
  await expect(service(page)).toHaveValue('Original draft only')
  expect(requests).toEqual([])
})

test('locking the sheet cancels a pending download', async ({ page }) => {
  await openSheet(page)
  await codes(page).fill('LOCKED-DRAFT')
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await page.route(/\/backup\.worker[.-]/, async route => {
    await gate
    await route.continue()
  })
  try {
    const requested = page.waitForRequest(/\/backup\.worker[.-]/)
    await backupMenu(page).click()
    await page.getByRole('menuitem', { name: 'Export backup' }).click()
    await requested
    await expect(backupMenu(page)).toHaveAttribute('aria-busy', 'true')
    await backupMenu(page).click()
    await page.getByRole('menuitem', { name: 'Lock this tab' }).click()
    await expect(page.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }
  await expect.poll(() => page.workers().length).toBe(0)
  expect(downloads).toEqual([])
})

test('reports a failed keyboard export and allows another download', async ({ page }) => {
  await openSheet(page)
  await service(page).fill('Retry this draft')
  await page.evaluate(() => {
    const create = URL.createObjectURL
    URL.createObjectURL = file => {
      if (file instanceof Blob && file.type === 'application/octet-stream') {
        URL.createObjectURL = create
        throw new Error('Download unavailable')
      }
      return create(file)
    }
  })
  const trigger = backupMenu(page)
  await trigger.press('ArrowDown')
  const exportItem = page.getByRole('menuitem', { name: 'Export backup' })
  await expect(exportItem).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Import backup' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('could not process the backup')
  await expect(trigger).toBeFocused()
  const backup = await exportBackup(page)
  expect(decryptBackup(backup, testPassphrase).draft.service).toBe('Retry this draft')
  await expect(page.getByRole('alert')).toBeHidden()
})

test.describe('Czech sheet setup', () => {
  test('shows and hides each passphrase independently', async ({ page }) => {
    await page.goto('/cs')
    const dialog = page.getByRole('dialog', { name: 'Zabezpečte svůj list' })
    const password = dialog.getByLabel('Heslo', { exact: true })
    const confirmation = dialog.getByLabel('Potvrzení hesla', { exact: true })
    const showPassword = dialog.getByRole('button', { name: 'Zobrazit heslo', exact: true })
    const showConfirmation = dialog.getByRole('button', { name: 'Zobrazit potvrzení hesla' })

    await expect(password).toHaveAttribute('type', 'password')
    await expect(confirmation).toHaveAttribute('type', 'password')
    await password.fill(phrase)
    await confirmation.fill(phrase)
    await showPassword.click()
    await expect(password).toHaveAttribute('type', 'text')
    await expect(password).toHaveValue(phrase)
    await expect(confirmation).toHaveAttribute('type', 'password')
    await confirmation.press('Tab')
    await expect(showConfirmation).toBeFocused()
    await page.keyboard.press('Space')
    await expect(confirmation).toHaveAttribute('type', 'text')
    await expect(showConfirmation).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Enter')
    await expect(confirmation).toHaveAttribute('type', 'password')
    await expect(password).toHaveAttribute('type', 'text')
    await showPassword.click()
    await expect(password).toHaveAttribute('type', 'password')
    await expect(dialog.getByRole('button', { name: 'Uložit zašifrovaný list', exact: true })).toBeEnabled()
  })
})

test('opens import from the Czech backup menu on a narrow screen with an empty sheet', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  await openSheet(page)
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const trigger = page.getByRole('button', { name: 'Zálohy', exact: true })
  await expect(trigger).toHaveText('')
  await trigger.click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(menu.getByRole('menuitem', { name: 'Exportovat zálohu' })).toBeDisabled()
  await menu.getByRole('menuitem', { name: 'Importovat zálohu' }).click()
  const dialog = page.getByRole('dialog', { name: 'Importovat zálohu' })
  const fileLabel = dialog.getByText('Soubor .paperkey', { exact: true })
  const fileTrigger = dialog.getByRole('button', { name: 'Soubor .paperkey Vybrat soubor zálohy', exact: true })
  const password = dialog.getByLabel('Heslo', { exact: true })
  const cancel = dialog.getByRole('button', { name: 'Zrušit' })
  await expect(fileLabel).toBeVisible()
  const fieldWidth = await password.evaluate(el => getComputedStyle(el).width)
  const buttonHeight = await cancel.evaluate(el => getComputedStyle(el).height)
  await expect(fileTrigger).toHaveCSS('width', fieldWidth)
  await expect(fileTrigger).toHaveCSS('height', buttonHeight)
  const choosing = page.waitForEvent('filechooser')
  await fileLabel.click()
  await (await choosing).setFiles(file(Buffer.from('test')))
  const selected = dialog.getByRole('button', { name: 'Soubor .paperkey test.paperkey', exact: true })
  await expect(selected).toHaveText('test.paperkey')
  await expect(dialog.getByText('test.paperkey', { exact: true })).toHaveCount(1)
  const replacing = page.waitForEvent('filechooser')
  await selected.press('Enter')
  const longName = 'paperkey-backup-for-a-very-long-account-name.paperkey'
  await (await replacing).setFiles({ ...file(Buffer.from('replacement')), name: longName })
  const replacement = dialog.getByRole('button', { name: `Soubor .paperkey ${longName}`, exact: true })
  await expect(replacement).toHaveText(longName)
  await expect(replacement).toHaveCSS('width', fieldWidth)
  await expect(replacement).toHaveCSS('height', buttonHeight)
  await dialog.getByRole('button', { name: 'Zobrazit heslo' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await cancel.click()
  await expect(trigger).toBeFocused()
})

test('cancel stops an in-progress restore before it can replace the session', async ({ page }) => {
  await openSheet(page)
  await service(page).fill('Keep this draft')
  const payload = { accounts: [], draft: { service: 'Restored draft', identifier: '', text: '', editingId: null } }
  const backup = encryptFixture(gzipSync(JSON.stringify(payload)))
  const dialog = await openImport(page)
  await dialog.locator('input[type=file]').setInputFiles(file(backup))
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)

  // Hold the worker script so even a fast device can cancel before decryption finishes.
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const requested = page.waitForRequest(/\/backup\.worker[.-]/)
  await page.route(/\/backup\.worker[.-]/, async route => {
    await gate
    await route.continue()
  })
  try {
    await dialog.getByRole('button', { name: 'Replace sheet' }).click()
    await requested
    await expect(dialog.getByRole('button', { name: 'Restoring…' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }
  await expect.poll(() => page.workers().length).toBe(0)
  await expect(service(page)).toHaveValue('Keep this draft')
})

test('exposes backup actions and keeps the passphrase and selected filename out of the UI-SDK snapshot', { tag: '@dev-agent' }, async ({ page }) => {
  await openSheet(page)
  const bridge = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent()
  }, '/tests/e2e/agent.ts')
  await service(page).fill('Test draft')
  const downloading = page.waitForEvent('download')
  expect((await bridge.evaluate(agent => agent.act({ steps: [{ ref: 'Backups', action: 'press', args: ['Export backup'] }] }))).ok).toBe(true)
  expect((await downloading).suggestedFilename()).toBe('paperkey-backup.paperkey')
  const importing = await openImport(page)
  await importing.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await importing.getByRole('button', { name: 'Show passphrase', exact: true }).click()
  const snapshot = await bridge.evaluate(agent => agent.snapshot())
  expect(snapshot).toContainEqual(expect.objectContaining({ label: 'Passphrase', value: '[redacted]' }))
  expect(JSON.stringify(snapshot)).not.toContain(phrase)
  const backup = file(Buffer.from('test'))
  await importing.locator('input[type=file]').setInputFiles(backup)
  await expect(importing.getByRole('button', { name: `.paperkey file ${backup.name}`, exact: true })).toHaveText(backup.name)
  expect(JSON.stringify(await bridge.evaluate(agent => agent.snapshot()))).not.toContain(backup.name)
})

test('stacks both full-width actions around a centered divider in English and Czech', async ({ page }) => {
  for (const [locale, width, or] of [['en', 900, 'or'], ['cs', 320, 'nebo']] as const) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/' + locale)
    const dialog = page.getByRole('dialog')
    const primary = dialog.getByRole('button', { name: /Save encrypted sheet|Uložit zašifrovaný list/ })
    const browse = dialog.getByRole('button', { name: /Import backup|Importovat zálohu/ })
    const divider = dialog.getByRole('separator', { name: or, exact: true })
    await expect(browse).toBeInViewport({ ratio: 1 })
    const field = (await dialog.locator('input[type=password]').first().boundingBox())!
    const top = (await primary.boundingBox())!
    const bottom = (await browse.boundingBox())!
    const text = await divider.evaluate(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().toJSON()
    })
    for (const box of [top, bottom]) {
      expect(box.width).toBeCloseTo(field.width)
      expect(box.x).toBeCloseTo(field.x)
    }
    expect(text.y).toBeGreaterThan(top.y + top.height)
    expect(text.bottom).toBeLessThan(bottom.y)
    expect(Math.abs(text.x + text.width / 2 - field.x - field.width / 2)).toBeLessThan(1)
    await expect(page.locator('input[type=file]')).toHaveAttribute('accept', '.paperkey')
  }
})

test('accepts one .paperkey backup over the entire card and keeps the form on rejected input', async ({ page }) => {
  await page.goto('/en')
  const gate = page.getByRole('dialog', { name: 'Protect your sheet' })
  const password = gate.getByLabel('Passphrase', { exact: true })
  await password.fill('Unfinished setup')
  const invalid = { ...file(Buffer.from('example')), name: 'notes.paperkey.txt' }
  await password.drop({ files: [invalid] })
  await expect(gate.getByRole('alert')).toHaveText('Choose one .paperkey file.')
  await expect(password).toHaveValue('Unfinished setup')
  const state = { accounts: [], draft: { service: 'From a dropped backup', identifier: '', text: 'DROP-123', editingId: null } }
  const valid = { ...file(encryptFixture(gzipSync(JSON.stringify(state)))), name: 'saved.PAPERKEY' }
  await gate.getByRole('heading', { name: 'Paperkey' }).drop({ files: [valid, { ...valid, name: 'second.paperkey' }] })
  await expect(gate.getByRole('alert')).toBeVisible()
  await gate.getByRole('heading', { name: 'Protect your sheet' }).drop({ files: [valid, invalid] })
  await expect(gate.getByRole('alert')).toBeVisible()
  await pickBackup(gate.getByRole('button', { name: 'Import backup' }), invalid)
  await expect(gate.getByRole('alert')).toBeVisible()
  await gate.drop({ files: [valid] })
  const importing = page.getByRole('dialog', { name: 'Import backup' })
  await expect(importing).toBeVisible()
  await expect(importing.getByText(valid.name, { exact: true })).toHaveCount(0)
  await expect(importing.getByText('.paperkey file', { exact: true })).toHaveCount(0)
  const backupPassword = importing.getByLabel('Passphrase', { exact: true })
  await expect(backupPassword).toBeFocused()
  await expect(backupPassword).toHaveValue('')
  await backupPassword.fill(phrase)
  await importing.getByRole('button', { name: 'Import backup' }).click()
  await expect(service(page)).toHaveValue('From a dropped backup')
})

test('shows a card-wide drop target during a desktop drag and clears it on exit', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Desktop file drag emulation uses the Chromium protocol.')
  await page.goto('/en')
  const card = page.getByRole('dialog', { name: 'Protect your sheet' })
  await expect(card).toBeVisible()
  const box = (await card.boundingBox())!
  await mkdir(info.outputDir, { recursive: true })
  const path = info.outputPath('sample.paperkey')
  await writeFile(path, 'example')
  const session = await page.context().newCDPSession(page)
  const drag = { x: box.x + 8, y: box.y + 8, data: { files: [path], items: [], dragOperationsMask: 1 } }
  await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragEnter' })
  await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver' })
  const feedback = card.getByRole('status').filter({ hasText: 'Drop your .paperkey backup here' })
  await expect(feedback).toBeVisible()
  const overlay = (await feedback.boundingBox())!
  expect(overlay.width).toBeGreaterThan(box.width - 20)
  expect(overlay.height).toBeGreaterThan(box.height - 20)
  await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver', x: box.x + box.width / 2, y: box.y + box.height / 2 })
  await expect(feedback).toBeVisible()
  await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver', x: box.x - 8 })
  await expect(feedback).toBeHidden()
  await session.send('Input.dispatchDragEvent', { ...drag, type: 'dragCancel', x: box.x - 8 })
})

test('initial import protects an existing sheet until a valid replacement is submitted', async ({ page, context }) => {
  await openSheet(page)
  await service(page).fill('Original draft')
  await page.evaluate(() => navigator.locks.request('backup-code-printer.sheet.v1', () => {}))
  const record = () => page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2'))
  const original = await record()
  const peer = await context.newPage()
  await peer.goto('/en')
  const trigger = peer.getByRole('button', { name: 'Import backup' })
  const state = { accounts: [], draft: { service: 'Imported draft', identifier: '', text: 'IMPORTED-234', editingId: null } }
  const backup = file(encryptFixture(gzipSync(JSON.stringify(state))))
  await pickBackup(trigger, backup)
  const dialog = peer.getByRole('dialog', { name: 'Import backup' })
  await expect(dialog).toHaveAccessibleDescription(/replace the saved accounts and draft/)
  await peer.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await pickBackup(trigger, backup)
  const submit = dialog.getByRole('button', { name: 'Replace sheet' })
  const password = dialog.getByLabel('Passphrase', { exact: true })
  await password.fill('incorrect')
  await submit.click()
  await expect(dialog.getByRole('alert')).toHaveText('The passphrase is incorrect or the file is damaged.')
  expect(await record()).toBe(original)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(trigger).toBeFocused()
  await pickBackup(trigger, backup)
  await expect(password).toHaveValue('')
  await expect(submit).toBeDisabled()
  await password.fill(phrase)
  await dialog.getByRole('checkbox').check()
  await submit.click()
  await expect(service(peer)).toHaveValue('Imported draft')
  await expect(codes(peer)).toHaveValue('IMPORTED-234')
  await peer.reload()
  await expect(service(peer)).toHaveValue('Imported draft')
  const locked = page.getByRole('dialog', { name: 'Unlock your sheet' })
  await locked.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
  await locked.getByRole('button', { name: 'Unlock sheet' }).click()
  await expect(locked.getByRole('alert')).toContainText('Cannot unlock the sheet')
})

test('canceling an initial import stops the worker before it can create a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  await page.goto('/cs')
  const trigger = page.getByRole('button', { name: 'Importovat zálohu' })
  await expect(trigger).toBeInViewport({ ratio: 1 })
  const state = { accounts: [], draft: { service: 'Canceled draft', identifier: '', text: '', editingId: null } }
  await pickBackup(trigger, file(encryptFixture(gzipSync(JSON.stringify(state)))))
  const dialog = page.getByRole('dialog', { name: 'Importovat zálohu' })
  await dialog.getByLabel('Heslo', { exact: true }).fill(phrase)
  const submit = dialog.getByRole('button', { name: 'Importovat zálohu' })
  await expect(submit).toBeInViewport({ ratio: 1 })
  let release!: () => void
  const resume = new Promise<void>(resolve => { release = resolve })
  await page.route(/\/backup\.worker[.-]/, async route => {
    await resume
    await route.continue()
  })
  try {
    const requested = page.waitForRequest(/\/backup\.worker[.-]/)
    await submit.click()
    await requested
    await dialog.getByRole('button', { name: 'Zrušit' }).click()
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }
  await expect(trigger).toBeFocused()
  await expect.poll(() => page.workers().length).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2'))).toBeNull()
})

test('a failed initial import preserves the saved sheet and remembered access in another tab', async ({ page, context }) => {
  await openSheet(page)
  await service(page).fill('Kept draft')
  await page.evaluate(() => navigator.locks.request('backup-code-printer.sheet.v1', () => {}))
  const peer = await context.newPage()
  await peer.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'backup-code-printer.sheet.v2') throw new DOMException('Full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await peer.goto('/en')
  const state = { accounts: [], draft: { service: 'Incoming', identifier: '', text: '', editingId: null } }
  await pickBackup(peer.getByRole('button', { name: 'Import backup' }), file(encryptFixture(gzipSync(JSON.stringify(state)))))
  const dialog = peer.getByRole('dialog', { name: 'Import backup' })
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button', { name: 'Replace sheet' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Check that browser storage is available')
  await page.reload()
  await expect(service(page)).toHaveValue('Kept draft')
})

test('exports a new tab-only sheet using the passphrase from setup', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  await openSheet(page)
  await codes(page).fill('TEMPORARY-CODES')
  expect(decryptBackup(await exportBackup(page), testPassphrase).draft.text).toBe('TEMPORARY-CODES')
  expect(await page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2'))).toBeNull()
})

test('exports the latest draft after browser storage fills up', async ({ page }) => {
  await openSheet(page)
  await page.evaluate(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === 'backup-code-printer.sheet.v2') throw new DOMException('Full', 'QuotaExceededError')
      set.call(this, name, value)
    }
  })
  await codes(page).fill('UNSAVED-CODES')
  await expect(page.getByRole('main').getByText(/cannot save your sheet/)).toBeVisible()
  expect(decryptBackup(await exportBackup(page), testPassphrase).draft.text).toBe('UNSAVED-CODES')
})

test('disables encrypted backups when Web Crypto is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }))
  await page.goto('/en')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Import backup' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Continue in this tab' }).click()
  await codes(page).fill('PRINT-ONLY')
  await backupMenu(page).click()
  await expect(page.getByRole('menuitem', { name: 'Export backup' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Import backup' })).toBeDisabled()
  expect(await page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2'))).toBeNull()
})

test('imports a backup into the current tab when persistent storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  await page.goto('/en')
  const state = { accounts: [], draft: { service: 'Temporary', identifier: '', text: 'TAB-ONLY', editingId: null } }
  await pickBackup(page.getByRole('button', { name: 'Import backup' }), file(encryptFixture(gzipSync(JSON.stringify(state)))))
  const dialog = page.getByRole('dialog', { name: 'Import backup' })
  await expect(dialog).toHaveAccessibleDescription(/available only in this tab/)
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await dialog.getByRole('button', { name: 'Import backup' }).click()
  await expect(codes(page)).toHaveValue('TAB-ONLY')
  await expect(page.getByRole('main').getByText(/cannot save your sheet/)).toBeVisible()
  await codes(page).fill('Updated in this tab')
  expect(decryptBackup(await exportBackup(page), phrase).draft.text).toBe('Updated in this tab')
  expect(await page.evaluate(() => localStorage.getItem('backup-code-printer.sheet.v2'))).toBeNull()
})

test('the initial import hides the filename and passphrase from the UI-SDK snapshot', { tag: '@dev-agent' }, async ({ page }) => {
  await page.goto('/en')
  const trigger = page.getByRole('button', { name: 'Import backup' })
  await expect(trigger).toBeVisible()
  const agent = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent()
  }, '/tests/e2e/agent.ts')
  const snapshotBeforeImport = await agent.evaluate(bridge => bridge.snapshot())
  expect(snapshotBeforeImport).toContainEqual(expect.objectContaining({ label: '.paperkey file' }))
  const selected = { ...file(Buffer.from('example')), name: 'private-fixture.paperkey' }
  const choosing = page.waitForEvent('filechooser')
  expect((await agent.evaluate(bridge => bridge.act({ steps: [{ ref: '.paperkey file', action: 'open' }] }))).ok).toBe(true)
  await (await choosing).setFiles(selected)
  const dialog = page.getByRole('dialog', { name: 'Import backup' })
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await dialog.getByRole('button', { name: 'Show passphrase', exact: true }).click()
  const snapshot = await agent.evaluate(bridge => bridge.snapshot())
  expect(snapshot).toContainEqual(expect.objectContaining({ label: 'Passphrase', value: '[redacted]' }))
  for (const value of [selected.name, phrase]) expect(JSON.stringify(snapshot)).not.toContain(value)
})
