import { expect, test } from '@playwright/test'

test.use({ locale: 'cs-CZ' })

test('shows the browser language and remembers a selection on a 280 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Akce s listem' }).getByRole('button', { name: 'Další možnosti tisku' })).toBeVisible()
  const banner = page.getByRole('banner')
  const trigger = banner.getByRole('combobox', { name: 'Jazyk', exact: true })
  await expect(trigger).toHaveText('CS')
  await expect(trigger).toHaveAccessibleDescription('Čeština')
  await expect(trigger).toBeInViewport({ ratio: 1 })
  await trigger.click()
  const list = page.getByRole('listbox', { name: 'Jazyk', exact: true })
  await expect(list).toBeInViewport({ ratio: 1 })
  const czech = list.getByRole('option', { name: 'Čeština', selected: true })
  const english = list.getByRole('option', { name: 'English', selected: false })
  await expect(czech).toHaveAttribute('lang', 'cs')
  await expect(english).toHaveAttribute('lang', 'en')
  for (const flag of [trigger.locator('img'), czech.locator('img'), english.locator('img')]) {
    await expect(flag).toBeVisible()
    await expect.poll(() => flag.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    const em = await flag.evaluate(img => getComputedStyle(img).fontSize)
    await expect(flag).toHaveCSS('height', em)
  }
  const czechFlag = await czech.locator('img').getAttribute('src')
  const englishFlag = await english.locator('img').getAttribute('src')
  expect(englishFlag).not.toBe(czechFlag)
  await expect(trigger.locator('img')).toHaveAttribute('src', czechFlag!)
  expect(await banner.evaluate(header => header.scrollWidth)).toBeLessThanOrEqual(280)
  await english.click()
  await expect(page.getByRole('listbox')).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Sheet actions' }).getByRole('button', { name: 'More print options' })).toBeVisible()

  await page.reload()
  const saved = banner.getByRole('combobox', { name: 'Language', exact: true })
  await expect(saved).toHaveText('EN')
  await expect(saved).toHaveAccessibleDescription('English')
  await expect(saved.locator('img')).toHaveAttribute('src', englishFlag!)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('Backup Code Printer')
})

test.describe('when the browser language is unsupported', () => {
  test.use({ locale: 'fr-FR' })

  test('starts in English and accepts a language change by keyboard', async ({ page }) => {
    await page.goto('/')
    const trigger = page.getByRole('combobox', { name: 'Language', exact: true })
    await expect(trigger).toHaveText('EN')
    for (const name of ['Dark theme', 'Session privacy']) {
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name, exact: true })).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(trigger).toBeFocused()
    await trigger.press('Enter')
    const english = page.getByRole('option', { name: 'English', selected: true })
    await expect(english).toBeFocused()
    await page.keyboard.press('ArrowDown')
    const czech = page.getByRole('option', { name: 'Čeština' })
    await expect(czech).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toBeHidden()
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveText('EN')

    await trigger.press('Space')
    await expect(english).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const translated = page.getByRole('combobox', { name: 'Jazyk', exact: true })
    await expect(translated).toBeFocused()
    await expect(translated).toHaveText('CS')
    await expect(page.getByRole('navigation', { name: 'Akce s listem' }).getByRole('button', { name: 'Další možnosti tisku' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
    await expect(page).toHaveTitle('Tisk záložních kódů')
  })
})

test('UI-SDK lists the native language names and applies a selection', { tag: '@dev-agent' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('combobox', { name: 'Jazyk' })).toBeVisible()
  const result = await page.evaluate(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    const agent = createAgent()
    const select = agent.snapshot().find(control => control.label === 'Jazyk')
    const choice = select?.items?.find(item => item.label === 'English')
    if (!select || !choice) throw new Error('Missing English option in the language selector')
    const action = await agent.act({ steps: [{ ref: select.ref, action: 'setValue', args: [choice.value] }] })
    return { select, action }
  }, '/tests/e2e/agent.ts')
  expect(result.select).toMatchObject({
    component: 'select', value: 'cs',
    items: [{ label: 'English', value: 'en' }, { label: 'Čeština', value: 'cs' }],
  })
  expect(result.action.ok, result.action.error?.message).toBe(true)
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveText('EN')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})
