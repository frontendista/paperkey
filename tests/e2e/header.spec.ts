import { sheetMenu } from './sheet-menu'
import { openSheet } from './open-sheet'
import { expect, test } from '@playwright/test'

test.use({ locale: 'en-US' })

test('centers the Paperkey logo and heading inside the login card', async ({ page }) => {
  await page.goto('/en')
  const card = page.getByRole('dialog', { name: 'Protect your sheet' })
  const brand = card.getByRole('heading', { name: 'Paperkey', exact: true })
  const title = card.getByRole('heading', { name: 'Protect your sheet' })
  await expect(card).toBeVisible()
  await expect(page.getByRole('banner', { includeHidden: true })).toHaveCount(0)
  for (const width of [1280, 320, 280]) {
    await page.setViewportSize({ width, height: 740 })
    await expect(brand.locator('svg')).toBeInViewport({ ratio: 1 })
    const bounds = (await card.boundingBox())!
    const center = bounds.x + bounds.width / 2
    for (const heading of [brand, title]) {
      const box = (await heading.boundingBox())!
      expect(Math.abs(box.x + box.width / 2 - center)).toBeLessThan(1)
    }
  }
})

test('keeps the ellipsis and split Print button on one row at every toolbar size', async ({ page }) => {
  await openSheet(page)
  const banner = page.getByRole('banner')
  const brand = banner.getByRole('heading', { name: 'Paperkey' })
  const more = sheetMenu(page)
  const print = banner.getByRole('button', { name: 'Print', exact: true })
  const options = banner.getByRole('button', { name: 'More print options' })
  await expect(banner.getByRole('button')).toHaveCount(3)
  await expect(more).toHaveText('')
  await expect(more.locator('svg')).toBeVisible()
  for (const width of [1280, 833, 832, 560, 512, 320, 280]) {
    await page.setViewportSize({ width, height: 720 })
    const brandBounds = (await brand.boundingBox())!
    const midline = brandBounds.y + brandBounds.height / 2
    let right = brandBounds.x + brandBounds.width
    for (const control of [more, print, options]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.abs(box.y + box.height / 2 - midline)).toBeLessThan(1)
      expect(box.x).toBeGreaterThanOrEqual(right - 1)
      right = box.x + box.width
    }
    expect(right + 5).toBeLessThanOrEqual(width)
  }
  await more.click()
  const menu = page.getByRole('menu', { name: 'More actions' })
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(menu.getByRole('separator')).toHaveCount(2)
  await expect(menu.getByRole('menuitem')).toHaveText(['Export backup', 'Import backup', 'Light theme', 'Language', 'Lock this tab', 'Delete sheet'], { useInnerText: true })

  await page.setViewportSize({ width: 320, height: 260 })
  await expect(menu).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem', { name: 'Delete sheet' })).toBeInViewport({ ratio: 1 })
})

test('locks the tab from the actions menu by keyboard', async ({ page }) => {
  await openSheet(page)
  const banner = page.getByRole('banner')
  await expect(banner.getByRole('button', { name: 'Privacy' })).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Privacy', includeHidden: true })).toHaveCount(0)
  await sheetMenu(page).press('ArrowDown')
  await page.keyboard.type('lock')
  const lock = page.getByRole('menuitem', { name: 'Lock this tab' })
  await expect(lock).toBeFocused()
  await lock.press('Enter')
  const unlock = page.getByRole('dialog', { name: 'Unlock your sheet' })
  await expect(unlock.getByRole('heading', { name: 'Paperkey', exact: true })).toBeVisible()
  await expect(page.getByRole('banner', { includeHidden: true })).toHaveCount(0)
})

test('labels the ellipsis button and asks for confirmation before deleting the sheet', async ({ page }) => {
  await openSheet(page)
  const trigger = sheetMenu(page)
  const tooltip = page.getByRole('tooltip', { name: 'More actions' })
  const clear = page.getByRole('menuitem', { name: 'Delete sheet' })
  const dialog = page.getByRole('alertdialog', { name: 'Delete this sheet?' })
  const service = page.getByRole('combobox', { name: 'Service name', exact: true })
  await trigger.hover()
  await expect(tooltip).toBeVisible()
  await trigger.click()
  await expect(clear).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()

  await service.fill('Draft to clear')
  await trigger.press('ArrowDown')
  await page.keyboard.press('End')
  await expect(clear).toBeFocused()
  await clear.press('Enter')
  await expect(dialog).toHaveAccessibleDescription('This removes all entries from this sheet. It also clears anything you have typed in the form.')
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(trigger).toBeFocused()
  await expect(service).toHaveValue('Draft to clear')

  await trigger.press('Space')
  await clear.click()
  await dialog.getByRole('button', { name: 'Delete sheet' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
})

test('UI-SDK requests approval before it clears the session', { tag: '@dev-agent' }, async ({ page }) => {
  await openSheet(page)
  const service = page.getByRole('combobox', { name: 'Service name', exact: true })
  await service.fill('Draft to keep')
  await sheetMenu(page).click()
  await page.getByRole('menuitem', { name: 'Delete sheet' }).click()
  const controls = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    let approved = false
    const agent = createAgent({ allow: step => !step.confirm || approved })
    return {
      clear(approve: boolean) {
        approved = approve
        return agent.act({ steps: [{ ref: 'Delete this sheet?', action: 'press', args: ['Delete sheet'] }] })
      },
    }
  }, '/tests/e2e/agent.ts')

  const refusal = await controls.evaluate(api => api.clear(false))
  expect(refusal.ok).toBe(false)
  expect(refusal.error?.message).toContain('This removes all entries from this sheet. It also clears anything you have typed in the form.')
  await expect(service).toHaveValue('Draft to keep')
  expect((await controls.evaluate(api => api.clear(true))).ok).toBe(true)
  await expect(page.getByRole('dialog', { name: 'Protect your sheet' })).toBeVisible()
})
