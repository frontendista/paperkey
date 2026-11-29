import { openSheet } from './open-sheet'
import { expect, test } from '@playwright/test'

test('prints the empty sheet heading and hides workspace navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openSheet(page)
  const controls = ['More actions', 'Workspace', 'Sheet actions'].map(label => page.getByLabel(label, { exact: true }))
  for (const control of controls) await expect(control).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'More print options', exact: true })).toBeDisabled()
  await expect(page.getByRole('menu')).toBeHidden()

  await page.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('menu')).toBeHidden()
  for (const control of controls) await expect(control).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Paperkey' })).toBeVisible()
})
