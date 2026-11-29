import { expect, test, type Locator } from '@playwright/test'

test.use({ locale: 'en-US', viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })

async function tapField(field: Locator) {
  await field.tap()
  await expect(field).toBeFocused()
  expect(await field.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
  expect(await field.page().evaluate(() => visualViewport?.scale)).toBe(1)
}

test('hides shortcut hints on iPhone and accepts a hardware keyboard shortcut', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'iPhone' }))
  await page.goto('/en')
  const submit = page.getByRole('button', { name: 'Add account', exact: true })
  await expect(submit).toBeVisible()
  await expect(submit.locator('kbd')).toBeHidden()
  await expect(submit).toHaveAttribute('aria-keyshortcuts', 'Meta+Enter')
  const service = page.getByRole('combobox', { name: 'Service name' })
  await service.fill('GitHub')
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('TEST-CODE')
  await codes.press('Meta+Enter')
  await expect(service).toHaveValue('')

  const backups = page.getByRole('button', { name: 'Backups', exact: true })
  await page.getByRole('button', { name: 'Delete sheet', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(backups).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText('Backups')
  await backups.tap()
  const item = page.getByRole('menuitem', { name: 'Export backup' })
  await expect(item).toBeVisible()
  await expect(item.locator('[data-slot="menu-shortcut"]')).toBeHidden()
})

test('keeps account and passphrase fields at a readable size when tapped', async ({ page }) => {
  await page.goto('/en')
  const service = page.getByRole('combobox', { name: 'Service name' })
  await tapField(service)
  await service.fill('Custom unmatched service')
  for (const name of ['Account identifier', 'Website', 'Recovery codes']) {
    await tapField(page.getByRole('textbox', { name, exact: true }))
  }
  await page.getByRole('radio', { name: 'Code', exact: true }).tap()
  for (const name of ['Label', 'Value']) {
    await tapField(page.getByRole('textbox', { name, exact: true }))
  }
  await page.getByRole('button', { name: 'Backups', exact: true }).tap()
  await page.getByRole('menuitem', { name: 'Export backup' }).tap()
  const dialog = page.getByRole('dialog', { name: 'Export backup' })
  await tapField(dialog.getByLabel('Passphrase', { exact: true }))
  await tapField(dialog.getByLabel('Confirm passphrase', { exact: true }))
})
