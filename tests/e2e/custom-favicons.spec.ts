import { openSheet } from './open-sheet'
import { expect, test, type Page } from '@playwright/test'
import { expectFixturePixels, holdFavicon, iconURL, interceptExternal, sendIcon } from './favicon-provider'

test.use({ locale: 'en-US' })

const sheetKey = 'backup-code-printer.sheet.v2'
const service = (page: Page) => page.getByRole('combobox', { name: 'Service name', exact: true })
const website = (page: Page) => page.getByRole('textbox', { name: /website/i })
const codes = (page: Page) => page.getByRole('textbox', { name: 'Recovery codes' })
const accounts = (page: Page) => page.getByRole('region', { name: 'Accounts on sheet' }).getByRole('listitem')
const sheet = (page: Page) => page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })

async function addAccount(page: Page, name: string, code: string, site?: string) {
  await service(page).fill(name)
  if (site) await website(page).fill(site)
  await codes(page).fill(code)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
}

async function settleSession(page: Page) {
  await page.evaluate(key => navigator.locks.request(key, () => {}), 'backup-code-printer.sheet.v1')
}

test('looks up only the saved hostname and keeps the icon in the encrypted sheet after reload', async ({ page, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!)
  await page.context().addCookies([{ name: 'provider-session', value: 'private-provider-cookie', url: 'https://icon.horse', secure: true, sameSite: 'None' }])
  await openSheet(page, '/?draft=private-referrer')
  const host = 'vault.paperkey-demo.com'
  const input = 'https://VAULT.PAPERKEY-DEMO.COM:8443/private-path?token=secret-query#private-fragment'
  await page.clock.install()
  await service(page).fill(input)
  await page.getByRole('textbox', { name: 'Account identifier' }).fill('private-account@sample.org')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await expect(codes(page)).toBeFocused()
  await codes(page).fill('PRIVATE-RECOVERY-1234')
  await page.clock.fastForward(3_000)
  expect(requests).toEqual([])

  const lookup = page.waitForRequest(iconURL(host))
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  const sentHeaders = await (await lookup).allHeaders()
  expect(sentHeaders).not.toHaveProperty('referer')
  expect(sentHeaders).not.toHaveProperty('cookie')
  const listIcon = accounts(page).locator('img')
  await expect(listIcon).toHaveAttribute('src', /^data:image\/png;base64,/)
  const src = (await listIcon.getAttribute('src'))!
  await expectFixturePixels(page, src)
  expect(requests).toEqual([iconURL(host)])
  await expect(sheet(page).locator('image')).toHaveAttribute('href', src)
  await page.emulateMedia({ media: 'print' })
  await expect(sheet(page).locator('image')).toHaveAttribute('href', src)
  await page.emulateMedia({ media: 'screen' })
  await accounts(page).getByRole('button', { name: /^Edit / }).click()
  await expect(service(page).locator('..').locator('img')).toHaveAttribute('src', src)

  await settleSession(page)
  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeTruthy()
  for (const value of [host, 'private-path', 'private-account', 'PRIVATE-RECOVERY-1234', src.split(',')[1]]) {
    expect(storage).not.toContain(value)
  }
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  await expect(listIcon).toHaveAttribute('src', src)
  await expect(service(page).locator('..').locator('img')).toHaveAttribute('src', src)
  await expect(codes(page)).toHaveValue('PRIVATE-RECOVERY-1234')
  expect(requests).toEqual([iconURL(host)])
})

test('an optional website supplies the icon for a custom name and reuses the saved hostname', async ({ page, baseURL }) => {
  const newHost = 'new.paperkey-demo.com'
  const requests = await interceptExternal(page, baseURL!, route =>
    sendIcon(route, route.request().url() === iconURL(newHost) ? 'github.com' : 'google.com'))
  await openSheet(page)
  const host = 'ledger.paperkey-demo.org'
  await addAccount(page, host, 'FIRST-ACCOUNT')
  const first = accounts(page).filter({ hasText: host })
  await expect(first.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)
  const src = (await first.locator('img').getAttribute('src'))!
  await addAccount(page, 'Household ledger', 'SECOND-ACCOUNT', 'https://LEDGER.PAPERKEY-DEMO.ORG/recovery?user=private')
  const second = accounts(page).filter({ hasText: 'Household ledger' })
  await expect(second.locator('img')).toHaveAttribute('src', src)
  await second.getByRole('button', { name: 'Edit Household ledger', exact: true }).click()
  await expect(service(page)).toHaveValue('Household ledger')
  await expect(website(page)).toHaveValue(host)
  await expect(codes(page)).toHaveValue('SECOND-ACCOUNT')
  await expect(service(page).locator('..').locator('img')).toHaveAttribute('src', src)
  await page.clock.install()
  await website(page).fill('https://NEW.PAPERKEY-DEMO.COM/secret?auth=private')
  await codes(page).fill('EDITED-ACCOUNT')
  await page.clock.fastForward(3_000)
  expect(requests).toEqual([iconURL(host)])
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect.poll(() => requests).toEqual([iconURL(host), iconURL(newHost)])
  const updated = second.locator('img')
  await expect(updated).toHaveAttribute('src', /^data:image\/png;base64,/)
  await expect(updated).not.toHaveAttribute('src', src)
  await expectFixturePixels(page, (await updated.getAttribute('src'))!, 'github.com')
  await expect(first.locator('img')).toHaveAttribute('src', src)
  await expect(sheet(page)).toContainText('Household ledger')
  await expect(sheet(page)).toContainText('EDITED-ACCOUNT')
})

test('catalog names, ambiguous text, credentials and private hosts never leave the browser', async ({ page, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!)
  await openSheet(page)
  await addAccount(page, 'GitHub', 'CATALOG')
  await expect(accounts(page).locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)
  const local = [
    'Team calendar', 'intranet', 'router.local', 'http://127.0.0.1:8080/private',
    'https://192.168.1.10/private', 'http://[::1]/', 'member@paperkey-demo.org',
    'https://member:secret@vault.paperkey-demo.com/private',
  ]
  for (const [i, value] of local.entries()) {
    await addAccount(page, value, `LOCAL-${i}`)
    const row = accounts(page).filter({ hasText: value })
    await expect(row).toBeVisible()
    await expect(row.locator('img')).toHaveCount(0)
  }
  await addAccount(page, 'Office portal', 'PRIVATE-WEBSITE', 'https://admin:private@team.paperkey-demo.org/')
  await expect(website(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(codes(page)).toHaveValue('PRIVATE-WEBSITE')
  await expect(accounts(page)).toHaveCount(local.length + 1)
  await expect(accounts(page).locator('img')).toHaveCount(1)
  expect(requests).toEqual([])
})

test('saves a custom domain offline and retries the favicon lookup on the next online save', async ({ page, context, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!)
  await openSheet(page)
  await expect(service(page)).toBeEditable()
  await context.setOffline(true)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  const host = 'offline.paperkey-demo.com'
  await addAccount(page, host, 'OFFLINE-1234')
  await expect(sheet(page)).toContainText('OFFLINE-1234')
  const icon = accounts(page).locator('img')
  await expect(icon).toHaveCount(0)
  expect(requests).toEqual([])

  await context.setOffline(false)
  await page.getByRole('button', { name: `Edit ${host}`, exact: true }).click()
  await expect(codes(page)).toHaveValue('OFFLINE-1234')
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(icon).toHaveAttribute('src', /^data:image\/png;base64,/)
  await expectFixturePixels(page, (await icon.getAttribute('src'))!)
  expect(requests).toEqual([iconURL(host)])
})

test('a missing or unreadable PNG keeps the account, recovery codes and fallback icon', async ({ page, baseURL }) => {
  const requests = await interceptExternal(page, baseURL!, route => {
    if (route.request().url().includes('/missing.')) return sendIcon(route, 'google.com', 404)
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png',
      body: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    })
  })
  await openSheet(page)
  const hosts = ['missing.paperkey-demo.com', 'invalid.paperkey-demo.org']
  for (const [index, host] of hosts.entries()) {
    const response = page.waitForResponse(iconURL(host))
    await addAccount(page, host, `PRESERVE-${index}`)
    expect((await response).status()).toBe(index === 0 ? 404 : 200)
  }
  await page.waitForLoadState('networkidle')
  await expect(accounts(page).locator('img')).toHaveCount(0)
  await settleSession(page)
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  for (const [index, host] of hosts.entries()) {
    await expect(accounts(page).filter({ hasText: host })).toBeVisible()
    await expect(sheet(page)).toContainText(`PRESERVE-${index}`)
  }
  await expect(accounts(page).locator('img')).toHaveCount(0)
  await expect(sheet(page).locator('image')).toHaveCount(0)
  expect(requests).toEqual(hosts.map(iconURL))
})

test('a late favicon keeps the identifier and recovery codes saved in another tab', async ({ page, context, baseURL }) => {
  const host = 'shared.paperkey-demo.org'
  const provider = await holdFavicon(page, baseURL!)
  await openSheet(page)
  await addAccount(page, host, 'ORIGINAL-CODE')
  await expect.poll(() => provider.requests).toEqual([iconURL(host)])
  const peer = await context.newPage()
  await interceptExternal(peer, baseURL!, route => route.abort())
  await openSheet(peer)
  await accounts(peer).getByRole('button', { name: `Edit ${host}` }).click()
  await peer.getByRole('textbox', { name: 'Account identifier' }).fill('updated@sample.org')
  await codes(peer).fill('UPDATED-CODE')
  await settleSession(peer)

  // Queue both writes before either tab can read the other tab's saved change.
  await peer.evaluate(key => new Promise<void>(acquired => {
    void navigator.locks.request(key, () => new Promise<void>(unlock => {
      window.addEventListener('release-test-lock', () => unlock(), { once: true })
      acquired()
    }))
  }), sheetKey)
  try {
    await peer.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expect(sheet(peer)).toContainText('UPDATED-CODE')
    provider.release()
    await expect(accounts(page).locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)
  } finally {
    provider.release()
    await peer.evaluate(() => window.dispatchEvent(new Event('release-test-lock')))
  }
  await settleSession(peer)
  await settleSession(page)
  for (const tab of [page, peer]) {
    await expect(accounts(tab)).toHaveCount(1)
    await expect(accounts(tab).locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)
    await expect(sheet(tab)).toContainText('updated@sample.org')
    await expect(sheet(tab)).toContainText('UPDATED-CODE')
    await expect(sheet(tab)).not.toContainText('ORIGINAL-CODE')
  }
})

for (const action of ['remove', 'clear'] as const) {
  test(`a late favicon response cannot restore content after ${action}`, async ({ page, baseURL }) => {
    const host = 'pending.paperkey-demo.org'
    const { requests, release } = await holdFavicon(page, baseURL!)
    await openSheet(page)
    try {
      await addAccount(page, 'Keep account', 'KEEP-1234')
      await addAccount(page, host, 'REMOVE-5678')
      await expect.poll(() => requests).toEqual([iconURL(host)])
      await expect(sheet(page)).toContainText('REMOVE-5678')
      if (action === 'remove') {
        await page.getByRole('button', { name: `Remove ${host}`, exact: true }).click()
        await page.getByRole('button', { name: 'Remove account', exact: true }).click()
      } else {
        await page.getByRole('button', { name: 'Delete sheet', exact: true }).click()
        await page.getByRole('alertdialog', { name: 'Delete this sheet?' }).getByRole('button', { name: 'Delete sheet', exact: true }).click()
      }
    } finally {
      release()
    }
    await page.waitForLoadState('networkidle')
    await settleSession(page)
    if (action === 'remove') page.once('dialog', dialog => dialog.accept())
    await page.reload()
    if (action === 'remove') {
      await expect(service(page)).toBeEditable()
      await expect(accounts(page)).toHaveCount(1)
      await expect(accounts(page)).toContainText('Keep account')
      await expect(accounts(page).locator('img')).toHaveCount(0)
      await expect(sheet(page)).toContainText('KEEP-1234')
      await expect(sheet(page)).not.toContainText('REMOVE-5678')
    } else {
      await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
      await expect(accounts(page)).toHaveCount(0)
      await expect(sheet(page)).toHaveCount(0)
      expect(await page.evaluate(key => localStorage.getItem(key), sheetKey)).toBeNull()
    }
    expect(requests).toEqual([iconURL(host)])
  })
}
