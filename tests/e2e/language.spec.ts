import { expect, test } from '@playwright/test'

test.use({ locale: 'cs-CZ' })

test('uses the browser language until the user selects another language', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Akce s listem' }).getByRole('button', { name: 'Další možnosti tisku' })).toBeVisible()
  const group = page.getByRole('radiogroup', { name: 'Jazyk' })
  await expect(group.getByRole('radio', { name: 'Čeština' })).toBeChecked()
  await group.getByRole('radio', { name: 'English' }).click()
  await expect(page.getByRole('navigation', { name: 'Sheet actions' }).getByRole('button', { name: 'More print options' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('Backup Code Printer')
})

test.describe('when the browser language is unsupported', () => {
  test.use({ locale: 'fr-FR' })

  test('starts in English and accepts a language change by keyboard', async ({ page }) => {
    await page.goto('/')
    const group = page.getByRole('radiogroup', { name: 'Language' })
    const english = group.getByRole('radio', { name: 'English' })
    await expect(english).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(english).toBeFocused()
    await page.keyboard.press('ArrowRight')

    const czech = page.getByRole('radio', { name: 'Čeština' })
    await expect(czech).toBeFocused()
    await expect(czech).toBeChecked()
    await expect(page.getByRole('navigation', { name: 'Akce s listem' }).getByRole('button', { name: 'Další možnosti tisku' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
    await expect(page).toHaveTitle('Tisk záložních kódů')
  })
})
