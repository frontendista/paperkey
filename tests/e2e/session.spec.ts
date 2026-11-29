import { openDeleteDialog, sheetMenu } from './sheet-menu'
import { enterSheet, openSheet, testPassphrase } from './open-sheet'
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

test.use({ locale: 'en-US' })

const legacyKey = 'backup-code-printer.sheet.v1'
const sheetKey = 'backup-code-printer.sheet.v2'
const ticketKey = sheetKey + '.unlock'
const service = (page: Page) => page.getByRole('combobox', { name: 'Service name', exact: true })
const identifier = (page: Page) => page.getByRole('textbox', { name: 'Account identifier' })
const codes = (page: Page) => page.getByRole('textbox', { name: 'Recovery codes' })

async function reloadPopulatedSheet(page: Page) {
  await Promise.all([
    page.waitForEvent('dialog').then(async dialog => {
      await dialog.accept()
      expect(dialog.type()).toBe('beforeunload')
    }),
    page.reload(),
  ])
}

async function settled(page: Page) {
  await page.evaluate(key => navigator.locks.request(key, () => {}), legacyKey)
}

async function holdWrites(page: Page) {
  await page.evaluate(key => new Promise<void>(acquired => {
    void navigator.locks.request(key, () => new Promise<void>(release => {
      window.addEventListener('release-lock', () => release(), { once: true })
      acquired()
    }))
  }), legacyKey)
}

async function addAccount(page: Page, name: string) {
  await service(page).fill(name)
  await codes(page).fill('SYNTHETIC-' + name)
  await page.getByRole('button', { name: 'Add account' }).click()
}

async function clear(page: Page) {
  if (await sheetMenu(page).isVisible()) await openDeleteDialog(page)
  else await page.getByRole('dialog').getByRole('button', { name: 'Delete sheet' }).click()
  await page.getByRole('alertdialog', { name: 'Delete this sheet?' }).getByRole('button', { name: 'Delete sheet' }).click()
}

async function holdNextEncryption(page: Page) {
  await page.evaluate(() => {
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle)
    crypto.subtle.encrypt = async (...args) => {
      crypto.subtle.encrypt = encrypt
      document.documentElement.dataset.encrypting = 'true'
      await new Promise<void>(resolve => window.addEventListener('release-encryption', () => resolve(), { once: true }))
      return encrypt(...args)
    }
  })
}

test('recovers the saved account and its unsaved edits on reload and a fresh tab', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page, 'Synthetic service')
  await page.getByRole('button', { name: /^Edit Synthetic service/ }).click()
  const renamedService = 'Custom draft service'
  await service(page).fill(renamedService)
  await identifier(page).fill('synthetic@example.invalid')
  await codes(page).fill('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await expect(codes(page)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await settled(page)

  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  for (const value of [testPassphrase, 'Synthetic service', renamedService, 'synthetic@example.invalid', 'SYNTHETIC-', 'FAKE-DRAFT-']) {
    expect(storage).not.toContain(value)
  }
  const key = (await context.cookies()).find(cookie => cookie.name.includes('paperkey-unlock-'))
  expect(key?.expires).toBe(-1)
  expect(key?.sameSite).toBe('Strict')
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeTruthy()

  await reloadPopulatedSheet(page)
  await expect(service(page)).toHaveValue(renamedService)
  await expect(page.getByRole('button', { name: /^Edit Synthetic service/ })).toBeVisible()
  await expect(codes(page)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await page.close()
  const revisit = await context.newPage()
  await revisit.goto('/')
  await expect(revisit.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
  await enterSheet(revisit, false)
  await expect(service(revisit)).toHaveValue(renamedService)
  await expect(identifier(revisit)).toHaveValue('synthetic@example.invalid')
  await expect(codes(revisit)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await revisit.getByRole('button', { name: 'Save changes' }).click()
  await expect(revisit.getByRole('button', { name: /^Edit Synthetic service/ })).toHaveCount(0)
  await revisit.getByRole('button', { name: `Edit ${renamedService} · synthetic@example.invalid`, exact: true }).click()
  await expect(service(revisit)).toHaveValue(renamedService)
  await expect(codes(revisit)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
})

test('keeps the latest input while an older draft is still encrypting', async ({ page }) => {
  await openSheet(page)
  await holdNextEncryption(page)
  await codes(page).fill('SYNTHETIC-FIRST')
  await expect(page.locator('html')).toHaveAttribute('data-encrypting', 'true')
  await codes(page).fill('SYNTHETIC-SECOND')
  await codes(page).fill('SYNTHETIC-LATEST')
  await sheetMenu(page).click()
  const lock = page.getByRole('menuitem', { name: 'Lock this tab' })
  await expect(lock).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('release-encryption')))
  await expect(lock).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(codes(page)).toHaveValue('SYNTHETIC-LATEST')
})

test('clear in another tab cancels an encryption already in progress', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page, 'Clear example')
  const other = await context.newPage()
  await openSheet(other)
  await expect(other.getByRole('button', { name: /^Edit Clear example/ })).toBeVisible()
  await holdNextEncryption(page)
  await codes(page).fill('SYNTHETIC-PENDING')
  await expect(page.locator('html')).toHaveAttribute('data-encrypting', 'true')
  await clear(other)
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Edit Clear example/ })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('release-encryption')))
  await settled(page)
  expect(await other.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
  expect(await other.evaluate(key => sessionStorage.getItem(key), ticketKey)).toBeNull()
  expect((await context.cookies()).some(cookie => cookie.name.includes('paperkey-unlock-'))).toBe(false)
  await other.reload()
  await expect(other.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
  await expect(other.getByRole('button', { name: /^Edit Clear example/ })).toHaveCount(0)
})

test('preserves separate accounts when two tabs save concurrently', async ({ page, context }) => {
  await openSheet(page)
  const other = await context.newPage()
  await openSheet(other)
  await expect(service(page)).toBeEditable()
  await expect(service(other)).toBeEditable()
  await holdWrites(page)
  await Promise.all([addAccount(page, 'Synthetic A'), addAccount(other, 'Synthetic B')])
  await page.evaluate(() => window.dispatchEvent(new Event('release-lock')))
  for (const tab of [page, other]) {
    await expect(tab.getByRole('button', { name: /^Edit Synthetic A/ })).toBeVisible()
    await expect(tab.getByRole('button', { name: /^Edit Synthetic B/ })).toBeVisible()
  }
})

test('saves the dragged account order in the sheet and keeps the active edit on reload', async ({ page }) => {
  await openSheet(page)
  const names = ['Account A', 'Account B', 'Account C']
  for (const name of names) await addAccount(page, name)
  await page.getByRole('button', { name: 'Edit Account A' }).click()
  await codes(page).fill('UNSAVED-EDIT')

  const handle = (name: string) => page.getByRole('button', { name: 'Reorder ' + name })
  await handle('Account A').dragTo(handle('Account C'), { steps: 12 })
  const expected = ['Account B', 'Account C', 'Account A']
  const list = page.getByRole('region', { name: 'Accounts on sheet' })
  const preview = page.getByRole('region', { name: 'Sheet preview' })
  await expect(list.locator('li strong')).toHaveText(expected)
  await expect(preview.locator('text').filter({ hasText: /^Account [ABC]$/ })).toHaveText(expected)
  await expect(page.locator('[data-print-document] text').filter({ hasText: /^Account [ABC]$/ })).toHaveText(expected)
  await settled(page)
  await reloadPopulatedSheet(page)
  await expect(list.locator('li strong')).toHaveText(expected)
  await expect(service(page)).toHaveValue('Account A')
  await expect(codes(page)).toHaveValue('UNSAVED-EDIT')
  await expect(list.getByRole('button', { name: 'Edit Account A' })).toBeDisabled()
})

test('merges a keyboard reorder with an account added concurrently in another tab', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page, 'Account A')
  await addAccount(page, 'Account B')
  await settled(page)
  const other = await context.newPage()
  await openSheet(other)
  const handle = other.getByRole('button', { name: 'Reorder Account B' })
  await expect(handle).toBeVisible()
  await holdWrites(page)
  try {
    await addAccount(page, 'Account C')
    await handle.press('Space')
    await expect(handle).toHaveAttribute('aria-pressed', 'true')
    await other.keyboard.press('ArrowUp')
    await expect(other.getByText('Position 1.', { exact: true })).toBeAttached()
    await other.keyboard.press('Space')
    await expect(handle).toBeFocused()
  } finally {
    await page.evaluate(() => window.dispatchEvent(new Event('release-lock')))
  }
  for (const tab of [page, other]) {
    await expect(tab.getByRole('region', { name: 'Accounts on sheet' }).locator('li strong'))
      .toHaveText(['Account B', 'Account A', 'Account C'])
  }
})

test('a tab with storage access can complete a clear from a blocked tab', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page, 'Clear from blocked tab')
  const peer = await context.newPage()
  await openSheet(peer)
  const savedAccount = peer.getByRole('button', { name: /^Edit Clear from blocked tab/ })
  await expect(savedAccount).toBeVisible()

  await page.evaluate(() => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('Blocked', 'SecurityError') } })
    Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} })
  })
  await clear(page)
  await expect(savedAccount).toHaveCount(0)
  await settled(peer)
  expect(await peer.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
  expect((await context.cookies()).some(cookie => cookie.name.includes('paperkey-unlock-'))).toBe(false)
})

test('requires confirmation and locks by default after a reload', { tag: '@dev-agent' }, async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 600 })
  await page.goto('/')
  const setup = page.getByRole('dialog', { name: 'Protect your sheet' })
  const password = setup.getByLabel('Passphrase', { exact: true })
  await expect(password).toBeFocused()
  const checkbox = setup.getByRole('checkbox')
  await expect(checkbox).not.toBeChecked()
  await expect(setup.getByRole('button', { name: 'Save encrypted sheet' })).toBeDisabled()
  await checkbox.press('Space')
  await expect(checkbox).toBeChecked()
  await checkbox.press('Space')
  await expect(checkbox).not.toBeChecked()
  await password.fill(testPassphrase)
  await setup.getByLabel('Confirm passphrase', { exact: true }).fill('different')
  const submit = setup.getByRole('button', { name: 'Save encrypted sheet' })
  await expect(submit).toBeInViewport({ ratio: 1 })
  await submit.click()
  await expect(setup.getByRole('alert')).toContainText('passphrases differ')
  await page.keyboard.press('Escape')
  await expect(setup).toBeVisible()
  const snapshot = await page.evaluate(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent().snapshot()
  }, '/tests/e2e/agent.ts')
  expect(snapshot).toContainEqual(expect.objectContaining({ label: 'Passphrase', value: '[redacted]' }))
  expect(JSON.stringify(snapshot)).not.toContain(testPassphrase)
  await enterSheet(page, false)
  await codes(page).fill('PRIVATE-DRAFT')
  await settled(page)
  expect(await page.evaluate(key => sessionStorage.getItem(key), ticketKey)).toBeNull()
  const record = await page.evaluate(key => localStorage.getItem(key), sheetKey)
  await page.reload()
  const dialog = page.getByRole('dialog', { name: 'Unlock your sheet' })
  await expect(dialog).toBeVisible()
  await expect(page.locator('body')).not.toContainText('PRIVATE-DRAFT')
  await dialog.getByLabel('Passphrase', { exact: true }).fill('wrong')
  await dialog.getByRole('button', { name: 'Unlock sheet' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Cannot unlock')
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toEqual(record)
  await enterSheet(page, false)
  await expect(codes(page)).toHaveValue('PRIVATE-DRAFT')
})

test('requires the passphrase when a remembered browser session ends', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page, 'Persistent account')
  await settled(page)
  expect(await page.evaluate(key => sessionStorage.getItem(key), ticketKey)).toBeTruthy()
  await context.clearCookies()
  await reloadPopulatedSheet(page)
  await expect(page.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
  expect(await page.evaluate(key => sessionStorage.getItem(key), ticketKey)).toBeNull()
  await enterSheet(page)
  await expect(page.getByRole('button', { name: 'Edit Persistent account' })).toBeVisible()
  await sheetMenu(page).click()
  await page.getByRole('menuitem', { name: 'Lock this tab' }).click()
  await expect(page.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
  expect(await page.evaluate(key => sessionStorage.getItem(key), ticketKey)).toBeNull()
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
})

test('copied web storage and cookies cannot resume a sheet in another profile', async ({ page, context, browser, baseURL }) => {
  await openSheet(page)
  await codes(page).fill('PROFILE-DRAFT')
  await settled(page)
  const ticket = await page.evaluate(key => sessionStorage.getItem(key), ticketKey)
  expect(ticket).toBeTruthy()
  const wrappingKeys = await page.evaluate(() => new Promise<{ extractable: boolean; usages: KeyUsage[] }[]>(resolve => {
    const request = indexedDB.open('paperkey-session')
    request.onsuccess = () => {
      const db = request.result
      const read = db.transaction('keys').objectStore('keys').getAll()
      read.onsuccess = () => {
        resolve(read.result.map(({ extractable, usages }: CryptoKey) => ({ extractable, usages })))
        db.close()
      }
    }
  }))
  expect(wrappingKeys).toEqual([{ extractable: false, usages: ['wrapKey', 'unwrapKey'] }])
  const copy = await browser.newContext({ baseURL, storageState: await context.storageState() })
  try {
    await copy.addInitScript(({ ticketKey, ticket }) => sessionStorage.setItem(ticketKey, ticket!), { ticketKey, ticket })
    const fresh = await copy.newPage()
    await fresh.goto('/')
    await expect(fresh.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
    await expect(codes(fresh)).toHaveCount(0)
    await enterSheet(fresh, false)
    await expect(codes(fresh)).toHaveValue('PROFILE-DRAFT')
  } finally { await copy.close() }
})

test('keeps corrupt ciphertext until the user confirms deletion', async ({ page }) => {
  await openSheet(page)
  const damaged = await page.evaluate(key => {
    const record = localStorage.getItem(key)!.slice(0, -8)
    localStorage.setItem(key, record)
    return record
  }, sheetKey)
  await page.reload()
  const dialog = page.getByRole('dialog', { name: 'Unlock your sheet' })
  await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByRole('button', { name: 'Unlock sheet' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Cannot unlock')
  const remove = dialog.getByRole('button', { name: 'Delete sheet' })
  const outline = await dialog.getByRole('button', { name: 'Import backup' }).evaluate(el => getComputedStyle(el).borderTopColor)
  await expect(remove).toHaveCSS('border-top-color', outline)
  await expect(remove.locator('.lucide-trash-2')).toBeVisible()
  await remove.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBe(damaged)
  await clear(page)
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
})

test('can unlock without remembering when IndexedDB is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', {
    get() { throw new DOMException('Blocked', 'SecurityError') },
  }))
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByLabel('Confirm passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button', { name: 'Save encrypted sheet' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Clear the checkbox')
  await dialog.getByRole('checkbox').uncheck()
  await dialog.getByRole('button', { name: 'Save encrypted sheet' }).click()
  await expect(service(page)).toBeEditable()
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Unlock your sheet' })).toBeVisible()
})

test('offers tab-only editing if the browser cannot save the encrypted sheet', async ({ page }) => {
  await page.addInitScript(sheetKey => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === sheetKey) throw new DOMException('Full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  }, sheetKey)
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByLabel('Confirm passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByRole('button', { name: 'Save encrypted sheet' }).click()
  await dialog.getByRole('button', { name: 'Continue in this tab' }).click()
  await addAccount(page, 'Temporary account')
  await expect(page.getByRole('main').getByText(/cannot save your sheet/)).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
})

test('protects the previous session before removing its old keys', async ({ page, context, baseURL }) => {
  const token = randomBytes(32)
  const share = randomBytes(32)
  const iv = randomBytes(12)
  const key = hkdfSync('sha256', share, token, legacyKey, 32)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key), iv)
  const state = { accounts: [], draft: { service: 'Older service', identifier: '', text: 'LEGACY-DRAFT', editingId: null } }
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(state)), cipher.final(), cipher.getAuthTag()])
  const record = iv.toString('base64') + '.' + encrypted.toString('base64')
  const url = new URL(baseURL!)
  await context.addCookies([{ name: 'bcp-session-' + url.port, value: token.toString('base64'), url: url.origin }])
  await page.goto('/')
  await page.evaluate(({ legacyKey, share, record }) => {
    localStorage.setItem(legacyKey, record)
    localStorage.setItem(legacyKey + '.share', share)
  }, { legacyKey, share: share.toString('base64'), record })
  await page.reload()
  await expect(page.getByRole('dialog')).toContainText('previous session')
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(record)
  await enterSheet(page, false)
  await expect(codes(page)).toHaveValue('LEGACY-DRAFT')
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()
  expect(await page.evaluate(key => localStorage.getItem(key + '.share'), legacyKey)).toBeNull()
  expect((await context.cookies()).some(cookie => cookie.name.includes('bcp-session-'))).toBe(false)
  await page.reload()
  await enterSheet(page, false)
  await expect(service(page)).toHaveValue('Older service')

  // Simulate a browser exit after the new record commits and before the old entries are removed.
  await page.evaluate(({ legacyKey, record, share }) => {
    localStorage.setItem(legacyKey, record)
    localStorage.setItem(legacyKey + '.share', share)
  }, { legacyKey, record, share: share.toString('base64') })
  await page.reload()
  await enterSheet(page, false)
  await expect(codes(page)).toHaveValue('LEGACY-DRAFT')
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()
  expect(await page.evaluate(key => localStorage.getItem(key + '.share'), legacyKey)).toBeNull()
})

test('keeps an unreadable previous session until deletion is confirmed', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(key => localStorage.setItem(key, 'lost-legacy-key'), legacyKey)
  await page.reload()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByLabel('Confirm passphrase', { exact: true }).fill(testPassphrase)
  await dialog.getByRole('button', { name: 'Save encrypted sheet' }).click()
  await expect(dialog.getByRole('alert')).toContainText('cannot read the previous session')
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe('lost-legacy-key')
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
  await clear(page)
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()
  await expect(dialog).toContainText('Choose a long, unique passphrase')
})

test('concurrent setup creates only one sheet and asks the other tab to unlock it', async ({ page, context }) => {
  await page.goto('/')
  const peer = await context.newPage()
  await peer.goto('/')
  for (const [tab, password] of [[page, 'first'], [peer, 'second']] as const) {
    const dialog = tab.getByRole('dialog', { name: 'Protect your sheet' })
    await dialog.getByLabel('Passphrase', { exact: true }).fill(password)
    await dialog.getByLabel('Confirm passphrase', { exact: true }).fill(password)
  }
  await holdWrites(page)
  await Promise.all([page, peer].map(tab => tab.getByRole('button', { name: 'Save encrypted sheet' }).click()))
  await page.evaluate(() => window.dispatchEvent(new Event('release-lock')))
  const locked = (tab: Page) => tab.getByRole('dialog', { name: 'Unlock your sheet' })
  await expect.poll(async () => Number(await locked(page).isVisible()) + Number(await locked(peer).isVisible())).toBe(1)
  const loser = await locked(page).isVisible() ? page : peer
  const winner = loser === page ? peer : page
  await addAccount(winner, 'Winning sheet')
  await locked(loser).getByLabel('Passphrase', { exact: true }).fill(winner === page ? 'first' : 'second')
  await locked(loser).getByRole('button', { name: 'Unlock sheet' }).click()
  await expect(loser.getByRole('button', { name: 'Edit Winning sheet' })).toBeVisible()
})

test('deleting temporary work leaves an inaccessible saved sheet intact', async ({ page, context }) => {
  await openSheet(page)
  await codes(page).fill('SAVED-DRAFT')
  await settled(page)
  const before = await page.evaluate(key => localStorage.getItem(key), sheetKey)
  const temporary = await context.newPage()
  await temporary.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  await openSheet(temporary)
  await codes(temporary).fill('TEMPORARY-DRAFT')
  await clear(temporary)
  await expect(temporary.getByRole('button', { name: 'Continue in this tab' })).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBe(before)
  await expect(codes(page)).toHaveValue('SAVED-DRAFT')
})

test('retries a failed save on the next edit and preserves the pending changes', async ({ page }) => {
  await openSheet(page)
  await page.evaluate(sheetKey => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === sheetKey) {
        Storage.prototype.setItem = set
        throw new DOMException('Full', 'QuotaExceededError')
      }
      set.call(this, key, value)
    }
  }, sheetKey)
  await service(page).fill('Failed save')
  await expect(page.getByRole('main').getByText(/cannot save your sheet/)).toBeVisible()
  await codes(page).fill('SECOND-EDIT')
  await expect(page.getByRole('main').getByText(/cannot save your sheet/)).toBeHidden()
  await page.reload()
  await expect(service(page)).toHaveValue('Failed save')
  await expect(codes(page)).toHaveValue('SECOND-EDIT')
})
