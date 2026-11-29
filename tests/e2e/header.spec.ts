import { openSheet } from './open-sheet'
import { expect, test } from '@playwright/test'

test.use({ locale: 'en-US' })

test('aligns the language selector with the header buttons at both toolbar sizes', async ({ page }) => {
  await openSheet(page)
  const banner = page.getByRole('banner')
  const brand = banner.getByRole('heading', { name: 'Paperkey' })
  const theme = banner.getByRole('button', { name: 'Dark theme' })
  const privacy = banner.getByRole('button', { name: 'Privacy' })
  const language = banner.getByRole('combobox', { name: 'Language' })
  const languageLabel = language.getByText('English', { exact: true })
  const print = banner.getByRole('button', { name: 'Print', exact: true })
  for (const width of [1280, 833, 832, 560, 512, 320, 280]) {
    await page.setViewportSize({ width, height: 720 })
    await expect(brand).toBeInViewport({ ratio: 1 })
    const brandBounds = (await brand.boundingBox())!
    const height = width < 833 ? '35px' : '39px'
    await expect(print).toHaveCSS('height', height)
    await expect(languageLabel).toHaveCSS('font', await print.evaluate(el => getComputedStyle(el).font))
    let previousRight = brandBounds.x + brandBounds.width
    for (const control of [theme, privacy, language]) {
      await expect(control).toHaveCSS('height', height)
      const bounds = (await control.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(previousRight)
      previousRight = bounds.x + bounds.width
    }
    expect(previousRight + 5, 'The focus outline fits inside the viewport').toBeLessThanOrEqual(width)
    const nav = (await banner.getByRole('navigation').boundingBox())!
    expect(nav.x + nav.width + 5, 'The print controls have room for focus').toBeLessThanOrEqual(width)
  }
})

test('shows session status only inside the privacy dialog', async ({ page }) => {
  await openSheet(page)
  const banner = page.getByRole('banner')
  const privacy = banner.getByRole('button', { name: 'Privacy' })
  const dialog = page.getByRole('dialog', { name: 'Privacy' })
  await expect(privacy).toHaveText('')
  await expect(banner.getByRole('status')).toBeHidden()
  await privacy.press('Enter')
  await expect(dialog).toHaveAccessibleDescription(/Files and codes stay in your browser/)
  await expect(dialog.getByRole('status')).toHaveText('Nothing to save yet')
  await dialog.getByRole('button', { name: 'Close' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(privacy).toBeFocused()

  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Draft service')
  await privacy.click()
  await expect(dialog.getByRole('status')).toHaveText('Sheet saved')
  await page.keyboard.press('Escape')
  await expect(privacy).toBeFocused()
  await expect(banner.getByText('Sheet saved', { exact: true })).toBeHidden()
})

test('shows the clear tooltip on hover and keyboard focus and asks before clearing', async ({ page }) => {
  await openSheet(page)
  const clear = page.getByRole('banner').getByRole('button', { name: 'Delete sheet' })
  const tooltip = page.getByRole('tooltip', { name: 'Delete sheet' })
  const dialog = page.getByRole('alertdialog', { name: 'Delete this sheet?' })
  const service = page.getByRole('combobox', { name: 'Service name', exact: true })
  await expect(clear).toHaveText('')
  await expect(clear).toBeDisabled()
  for (const name of ['Delete sheet', 'Print', 'More print options']) {
    const action = page.getByRole('navigation').getByRole('button', { name, exact: true })
    await expect(action).toHaveCSS('cursor', 'not-allowed')
    await expect(action.locator('svg')).toHaveCSS('cursor', 'not-allowed')
  }
  await clear.hover()
  await expect(tooltip).toBeVisible()
  await clear.press('Enter')
  await expect(dialog).toBeHidden()

  await service.fill('Draft to clear')
  await service.hover()
  await expect(tooltip).toBeHidden()
  await expect(clear).toBeEnabled()
  await expect(clear).toHaveCSS('cursor', 'pointer')
  await expect(clear.locator('.lucide-trash-2')).toBeVisible()
  await clear.hover()
  await expect(tooltip).toBeVisible()
  await service.hover()
  await expect(tooltip).toBeHidden()

  await clear.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(clear).toBeFocused()
  await expect(tooltip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tooltip).toBeHidden()
  await expect(clear).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveAccessibleDescription('This removes all entries from this sheet. It also clears anything you have typed in the form.')
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(clear).toBeFocused()
  await expect(service).toHaveValue('Draft to clear')

  await clear.press('Space')
  await dialog.getByRole('button', { name: 'Delete sheet' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
})

test('UI-SDK can open privacy and requests approval before it clears the session', { tag: '@dev-agent' }, async ({ page }) => {
  await openSheet(page)
  const service = page.getByRole('combobox', { name: 'Service name', exact: true })
  await service.fill('Draft to keep')
  const controls = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    let approved = false
    const agent = createAgent({ allow: step => !step.confirm || approved })
    return {
      privacy: () => agent.act({ steps: [{ ref: 'Privacy', action: 'press' }] }),
      close: () => agent.act({ steps: [{ ref: 'Privacy', action: 'press', args: ['Close'] }] }),
      clear(approve: boolean) {
        approved = approve
        return agent.act({ steps: [{ ref: 'Delete sheet', action: 'press', args: ['Delete sheet'] }] })
      },
    }
  }, '/tests/e2e/agent.ts')

  expect((await controls.evaluate(api => api.privacy())).ok).toBe(true)
  await expect(page.getByRole('dialog', { name: 'Privacy' })).toBeVisible()
  expect((await controls.evaluate(api => api.close())).ok).toBe(true)
  const refusal = await controls.evaluate(api => api.clear(false))
  expect(refusal.ok).toBe(false)
  expect(refusal.error?.message).toContain('This removes all entries from this sheet. It also clears anything you have typed in the form.')
  await expect(service).toHaveValue('Draft to keep')
  expect((await controls.evaluate(api => api.clear(true))).ok).toBe(true)
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
})
