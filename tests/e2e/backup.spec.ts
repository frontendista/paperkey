import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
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

async function openBackup(page: Page, name: 'Export backup' | 'Import backup') {
  await backupMenu(page).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
  return page.getByRole('dialog', { name, exact: true })
}

for (const [platform, modifier] of [['MacIntel', 'Meta'], ['Win32', 'Control']]) {
  test(`opens Export backup with ${modifier}+S from the editor and the backup menu`, async ({ page }) => {
    await page.addInitScript(platform => {
      Object.defineProperty(navigator, 'platform', { value: platform })
      Object.defineProperty(navigator, 'userAgent', { value: `Mozilla/5.0 (${platform})` })
    }, platform)
    await page.goto('/')
    const shortcut = `${modifier}+s`
    const dialog = page.getByRole('dialog', { name: 'Export backup', exact: true })
    await backupMenu(page).hover()
    const hint = modifier === 'Meta' ? '⌘S' : 'Ctrl+S'
    await expect(page.getByRole('tooltip')).toContainText(hint)
    await expect(page.getByRole('tooltip')).toContainText('to export')
    await expect(codes(page)).toBeEditable()
    await codes(page).press(shortcut)
    await expect(dialog).toBeHidden()

    await codes(page).fill('EXAMPLE-DRAFT')
    await codes(page).press(shortcut)
    const password = dialog.getByLabel('Passphrase', { exact: true })
    await expect(password).toBeFocused()
    await password.fill('example passphrase')
    await password.press(shortcut)
    await expect(password).toHaveValue('example passphrase')
    await password.press('Escape')
    await expect(codes(page)).toBeFocused()

    await backupMenu(page).click()
    const item = page.getByRole('menuitem', { name: 'Export backup', exact: true })
    await expect(item).toHaveAttribute('aria-keyshortcuts', `${modifier}+S`)
    await expect(item.locator('[data-slot="menu-shortcut"]')).toContainText(hint)
    await item.press(shortcut)
    await expect(password).toBeFocused()
    await expect(page.getByRole('menu')).toBeHidden()
    await password.press('Escape')

    const restore = await openBackup(page, 'Import backup')
    await restore.getByLabel('Passphrase', { exact: true }).press(shortcut)
    await expect(restore).toBeVisible()
    await expect(dialog).toBeHidden()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Delete sheet', exact: true }).click()
    const confirmation = page.getByRole('alertdialog')
    await confirmation.getByRole('button', { name: 'Cancel' }).press(shortcut)
    await expect(confirmation).toBeVisible()
    await expect(dialog).toBeHidden()
  })
}

async function exportBackup(page: Page) {
  const dialog = await openBackup(page, 'Export backup')
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await dialog.getByLabel('Confirm passphrase').fill(phrase)
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('paperkey-backup.paperkey')
  await expect(dialog).toBeHidden()
  return readFile((await download.path())!)
}

function file(buffer: Buffer) {
  return { name: 'test.paperkey', mimeType: 'application/octet-stream', buffer }
}

function key(header: Buffer) {
  return pbkdf2Sync(phrase, header.subarray(12, 28), header.readUInt32BE(8), 32, 'sha256')
}

function encryptFixture(payload: Buffer) {
  const header = Buffer.concat([Buffer.from('PKEY'), Buffer.from([1, 1, 1, 1]), Buffer.alloc(4), randomBytes(28)])
  header.writeUInt32BE(600_000, 8)
  const cipher = createCipheriv('aes-256-gcm', key(header), header.subarray(28))
  cipher.setAAD(header)
  return Buffer.concat([header, cipher.update(payload), cipher.final(), cipher.getAuthTag()])
}

test('downloads a self-contained gzip backup and restores the exact sheet and edit in a new browser session', async ({ page, browser, baseURL }) => {
  await page.goto('/')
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
  expect(second.subarray(12, 28)).not.toEqual(backup.subarray(12, 28))
  expect(second.subarray(28, 40)).not.toEqual(backup.subarray(28, 40))
  for (const secret of [phrase, '00-01', 'draft@example.invalid']) expect(backup.includes(secret)).toBe(false)
  const header = backup.subarray(0, 40)
  const decipher = createDecipheriv('aes-256-gcm', key(header), header.subarray(28))
  decipher.setAAD(header)
  decipher.setAuthTag(backup.subarray(-16))
  const json = gunzipSync(Buffer.concat([decipher.update(backup.subarray(40, -16)), decipher.final()]))
  const { accounts, draft } = JSON.parse(json.toString())
  expect(accounts).toMatchObject([{ service: 'Test one', codes: [' 00-01 ', '00-02'] }, { service: 'Účet dvě', codes: ['0012', '0012'] }])
  expect(draft).toEqual({ service: 'Účet dvě', identifier: 'draft@example.invalid', text: 'pending\n', editingId: accounts[1].id })

  const fresh = await browser.newContext({ baseURL, locale: 'en-US' })
  try {
    const target = await fresh.newPage()
    await target.goto('/')
    await addAccount(target, 'Replace me', 'TEST-OLD')
    await service(target).fill('Old draft')
    const dialog = await openBackup(target, 'Import backup')
    await expect(dialog).toHaveAccessibleDescription(/replace all entries on this sheet/)
    await dialog.locator('input[type=file]').setInputFiles(file(backup))
    await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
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
    await peer.goto('/')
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
  await page.goto('/')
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
    const dialog = await openBackup(fresh, 'Import backup')
    await dialog.locator('input[type=file]').setInputFiles(file(backup))
    await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
    await dialog.getByRole('button', { name: 'Replace sheet' }).click()
    await expect(dialog).toBeHidden()
    await expect(fresh.getByRole('radio', { name: 'Code', exact: true })).toBeChecked()
    await expect(fresh.getByRole('textbox', { name: 'Label', exact: true })).toHaveValue('Edited label')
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
  await page.goto('/')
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
    await target.goto('/')
    const restoring = await openBackup(target, 'Import backup')
    await restoring.locator('input[type=file]').setInputFiles(file(backup))
    await restoring.getByLabel('Passphrase', { exact: true }).fill(phrase)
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
  await page.goto('/')
  await service(page).fill('Original draft only')
  const valid = await exportBackup(page)
  await service(page).fill('Keep this draft on failure')
  const dialog = await openBackup(page, 'Import backup')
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
    [encryptFixture(gzipSync(JSON.stringify(badDraft))), invalid],
    [encryptFixture(Buffer.from('not gzip')), invalid],
    [encryptFixture(gzipSync(Buffer.alloc(16 * 1024 * 1024 + 1))), 'The backup exceeds the 16 MiB limit for uncompressed data.'],
  ]
  for (const favicon of malformedFavicons) {
    const account = { id: 'one', service: 'Archive', identifier: '', codes: ['SAFE-1234'], website: 'archive.paperkey-demo.org', favicon }
    const draft = { service: '', identifier: '', text: '', editingId: null }
    damaged.push([encryptFixture(gzipSync(JSON.stringify({ accounts: [account], draft }))), invalid])
  }
  await password.fill(phrase)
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

test('checks export confirmation, clears passphrases on cancel, and restores keyboard focus', async ({ page }) => {
  await page.goto('/')
  await service(page).fill('Example')
  const trigger = backupMenu(page)
  await expect(trigger).toHaveText('')
  await trigger.press('ArrowDown')
  const exportItem = page.getByRole('menuitem', { name: 'Export backup' })
  await expect(exportItem).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Import backup' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Export backup' })
  const download = dialog.getByRole('button', { name: 'Download', exact: true })
  const password = dialog.getByLabel('Passphrase', { exact: true })
  await expect(download).toBeDisabled()
  await password.fill('first')
  await dialog.getByLabel('Confirm passphrase').fill('second')
  await download.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('passphrases differ')
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await exportItem.press('Enter')
  await expect(password).toHaveValue('')
  await expect(dialog.getByLabel('Confirm passphrase')).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test.describe('Czech export dialog', () => {
  test.use({ locale: 'cs-CZ' })

  test('shows and hides each passphrase independently', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('combobox', { name: 'Název služby' }).fill('Test')
    await page.getByRole('button', { name: 'Zálohy', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Exportovat zálohu' }).click()
    const dialog = page.getByRole('dialog', { name: 'Exportovat zálohu' })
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
    await expect(dialog.getByRole('button', { name: 'Stahnout', exact: true })).toBeEnabled()
  })
})

test('opens import from the Czech backup menu on a narrow screen with an empty sheet', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  await page.goto('/')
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
  await page.goto('/')
  await service(page).fill('Keep this draft')
  const payload = { accounts: [], draft: { service: 'Restored draft', identifier: '', text: '', editingId: null } }
  const backup = encryptFixture(gzipSync(JSON.stringify(payload)))
  const dialog = await openBackup(page, 'Import backup')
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
  await page.goto('/')
  const bridge = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent()
  }, '/tests/e2e/agent.ts')
  await service(page).fill('Test draft')
  expect((await bridge.evaluate(agent => agent.act({ steps: [{ ref: 'Backups', action: 'press', args: ['Export backup'] }] }))).ok).toBe(true)
  const dialog = page.getByRole('dialog', { name: 'Export backup' })
  await dialog.getByLabel('Passphrase', { exact: true }).fill(phrase)
  await dialog.getByRole('button', { name: 'Show passphrase', exact: true }).click()
  const snapshot = await bridge.evaluate(agent => agent.snapshot())
  expect(snapshot).toContainEqual(expect.objectContaining({ label: 'Passphrase', value: '[redacted]' }))
  expect(JSON.stringify(snapshot)).not.toContain(phrase)

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  const importing = await openBackup(page, 'Import backup')
  const backup = file(Buffer.from('test'))
  await importing.locator('input[type=file]').setInputFiles(backup)
  await expect(importing.getByRole('button', { name: `.paperkey file ${backup.name}`, exact: true })).toHaveText(backup.name)
  expect(JSON.stringify(await bridge.evaluate(agent => agent.snapshot()))).not.toContain(backup.name)
})
