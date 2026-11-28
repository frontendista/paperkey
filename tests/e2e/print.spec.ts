import { expect, test } from '@playwright/test'

test('keeps the heading and hides the language selector when printing', async ({ page }) => {
  await page.goto('/')
  const selector = page.getByRole('radiogroup', { includeHidden: true })
  await expect(selector).toBeVisible()

  await page.emulateMedia({ media: 'print' })
  await expect(selector).toBeHidden()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})
