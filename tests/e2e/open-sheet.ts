import { expect, type Page } from '@playwright/test'

export const testPassphrase = ' E2E sheet passphrase 🗝 '

export async function enterSheet(page: Page, remember = true) {
  const dialog = page.getByRole('dialog')
  const workspace = page.getByRole('navigation')
  await expect(dialog.or(workspace)).toBeVisible()
  if (await workspace.isVisible()) return
  const field = dialog.getByLabel(/^(Passphrase|Heslo)$/)
  if (await field.isVisible()) {
    await field.fill(testPassphrase)
    const confirmation = dialog.getByLabel(/^(Confirm passphrase|Potvrzení hesla)$/)
    if (await confirmation.isVisible()) await confirmation.fill(testPassphrase)
    const checkbox = dialog.getByRole('checkbox')
    if (remember && await checkbox.isVisible()) await checkbox.check()
  }
  await dialog.locator('button[type=submit]').click()
  await expect(workspace).toBeVisible()
}

export async function openSheet(page: Page, url = '/') {
  await page.goto(url)
  await enterSheet(page)
}
