import { expect, test } from '@playwright/test'

test('prints the empty sheet heading and hides workspace navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const controls = ['Language', 'Workspace', 'Sheet actions'].map(label => page.getByLabel(label, { exact: true }))
  for (const control of controls) await expect(control).toBeVisible()

  await page.emulateMedia({ media: 'print' })
  for (const control of controls) await expect(control).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Backup Code Printer' })).toBeVisible()
})
