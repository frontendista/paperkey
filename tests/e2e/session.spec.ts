import { expect, test, type Page } from '@playwright/test'

test.use({ locale: 'en-US' })

const sheetKey = 'backup-code-printer.sheet.v1'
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
  await page.evaluate(key => navigator.locks.request(key, () => {}), sheetKey)
}

async function holdWrites(page: Page) {
  await page.evaluate(key => new Promise<void>(acquired => {
    void navigator.locks.request(key, () => new Promise<void>(release => {
      window.addEventListener('release-lock', () => release(), { once: true })
      acquired()
    }))
  }), sheetKey)
}

async function addAccount(page: Page, name: string) {
  await service(page).fill(name)
  await codes(page).fill('SYNTHETIC-' + name)
  await page.getByRole('button', { name: 'Add account' }).click()
}

async function clear(page: Page) {
  await page.getByRole('button', { name: 'Delete sheet' }).click()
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
  await page.goto('/')
  await addAccount(page, 'Synthetic service')
  await page.getByRole('button', { name: /^Edit Synthetic service/ }).click()
  const renamedService = 'Custom draft service'
  await service(page).fill(renamedService)
  await identifier(page).fill('synthetic@example.invalid')
  await codes(page).fill('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await expect(codes(page)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await settled(page)

  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  for (const value of ['Synthetic service', renamedService, 'synthetic@example.invalid', 'SYNTHETIC-', 'FAKE-DRAFT-']) {
    expect(storage).not.toContain(value)
  }
  const key = (await context.cookies()).find(cookie => cookie.name.includes('bcp-session-'))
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
  await expect(service(revisit)).toHaveValue(renamedService)
  await expect(identifier(revisit)).toHaveValue('synthetic@example.invalid')
  await expect(codes(revisit)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
  await revisit.getByRole('button', { name: 'Save changes' }).click()
  await expect(revisit.getByRole('button', { name: /^Edit Synthetic service/ })).toHaveCount(0)
  await revisit.getByRole('button', { name: `Edit ${renamedService} · synthetic@example.invalid`, exact: true }).click()
  await expect(service(revisit)).toHaveValue(renamedService)
  await expect(codes(revisit)).toHaveValue('FAKE-DRAFT-ONE\nFAKE-DRAFT-TWO')
})

test('cannot restore encrypted account data without its session cookie', async ({ page, context }) => {
  await page.goto('/')
  await addAccount(page, 'Cookie example')
  await settled(page)
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeTruthy()
  await context.clearCookies()
  await reloadPopulatedSheet(page)
  await expect(service(page)).toBeEditable()
  await expect(page.getByRole('button', { name: /^Edit Cookie example/ })).toHaveCount(0)
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
})

test('the cookie sent on a normal request cannot decrypt the stored sheet', async ({ page, context }) => {
  await page.goto('/')
  await addAccount(page, 'Network example')
  await settled(page)
  const response = page.waitForResponse(response => response.url().endsWith('/?session-network-check'))
  await page.evaluate(async () => { await fetch('/?session-network-check') })
  const request = (await response).request()
  const cookie = await request.headerValue('cookie')
  const nonce = (await context.cookies()).find(item => item.name.includes('bcp-session-'))!
  expect(cookie?.includes(nonce.name + '=' + nonce.value)).toBe(true)
  const result = await page.evaluate(async ({ sheetKey, cookie, token }) => {
    const localShare = localStorage.getItem(sheetKey + '.share')!
    const bytes = (base64: string) => Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    const [iv, ciphertext] = localStorage.getItem(sheetKey)!.split('.').map(bytes)
    const key = await crypto.subtle.importKey('raw', bytes(token), 'AES-GCM', false, ['decrypt'])
    const cookieDecrypts = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext).then(() => true, () => false)
    localStorage.removeItem(sheetKey + '.share')
    return { cookieDecrypts, shareOnRequest: cookie!.includes(localShare) }
  }, { sheetKey, cookie, token: nonce.value })
  expect(result).toEqual({ cookieDecrypts: false, shareOnRequest: false })
  await reloadPopulatedSheet(page)
  await expect(service(page)).toBeEditable()
  await expect(page.getByRole('button', { name: /^Edit Network example/ })).toHaveCount(0)
})

test('keeps the latest input while an older draft is still encrypting', async ({ page }) => {
  await page.goto('/')
  await holdNextEncryption(page)
  await codes(page).fill('SYNTHETIC-FIRST')
  await expect(page.locator('html')).toHaveAttribute('data-encrypting', 'true')
  await codes(page).fill('SYNTHETIC-SECOND')
  await codes(page).fill('SYNTHETIC-LATEST')
  await page.getByRole('button', { name: 'Privacy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Privacy' })
  await expect(dialog.getByRole('status')).toHaveText('Saving…')
  await page.evaluate(() => window.dispatchEvent(new Event('release-encryption')))
  await expect(dialog.getByRole('status')).toHaveText('Sheet saved')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await expect(codes(page)).toHaveValue('SYNTHETIC-LATEST')
})

test('clear in another tab cancels an encryption already in progress', async ({ page, context }) => {
  await page.goto('/')
  await addAccount(page, 'Clear example')
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByRole('button', { name: /^Edit Clear example/ })).toBeVisible()
  await holdNextEncryption(page)
  await codes(page).fill('SYNTHETIC-PENDING')
  await expect(page.locator('html')).toHaveAttribute('data-encrypting', 'true')
  await clear(other)
  await expect(codes(page)).toHaveValue('')
  await expect(page.getByRole('button', { name: /^Edit Clear example/ })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('release-encryption')))
  await settled(page)
  expect(await other.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
  expect(await other.evaluate(key => localStorage.getItem(key + '.share'), sheetKey)).toBeNull()
  expect((await context.cookies()).some(cookie => cookie.name.includes('bcp-session-'))).toBe(false)
  await other.reload()
  await expect(service(other)).toBeEditable()
  await expect(codes(other)).toHaveValue('')
  await expect(other.getByRole('button', { name: /^Edit Clear example/ })).toHaveCount(0)
})

test('preserves separate accounts when two tabs save concurrently', async ({ page, context }) => {
  await page.goto('/')
  const other = await context.newPage()
  await other.goto('/')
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
  await page.goto('/')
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
  await page.goto('/')
  await addAccount(page, 'Account A')
  await addAccount(page, 'Account B')
  await settled(page)
  const other = await context.newPage()
  await other.goto('/')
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
  await page.goto('/')
  await addAccount(page, 'Clear from blocked tab')
  const peer = await context.newPage()
  await peer.goto('/')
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
  expect((await context.cookies()).some(cookie => cookie.name.includes('bcp-session-'))).toBe(false)
})

for (const blocked of ['storage', 'cookies'] as const) {
  test('keeps the form usable when the browser blocks ' + blocked, async ({ page }) => {
    await page.addInitScript(({ blocked, sheetKey }) => {
      if (blocked === 'cookies') {
        Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} })
      } else {
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === sheetKey) throw new DOMException('Storage unavailable', 'QuotaExceededError')
          setItem.call(this, key, value)
        }
      }
    }, { blocked, sheetKey })
    await page.goto('/')
    await addAccount(page, 'Memory example')
    await expect(page.getByRole('button', { name: /^Edit Memory example/ })).toBeVisible()
    const warning = 'This browser cannot save your sheet. Keep this tab open until you print or download it.'
    await expect(page.getByRole('main').getByText(warning, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Privacy' }).click()
    const dialog = page.getByRole('dialog', { name: 'Privacy' })
    await expect(dialog.getByRole('status')).toHaveText('Tab only')
    await expect(dialog).toHaveAccessibleDescription(/This browser cannot save your sheet/)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await reloadPopulatedSheet(page)
    await expect(service(page)).toBeEditable()
    await expect(page.getByRole('button', { name: /^Edit Memory example/ })).toHaveCount(0)
    expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
  })
}
