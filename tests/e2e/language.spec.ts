import { expect, test, type Locator } from '@playwright/test'

test.use({ locale: 'cs-CZ' })

async function expectFlagSize(control: Locator, aspectRatio: number) {
  const flag = control.locator('img')
  await expect(flag).toBeVisible()
  await expect.poll(() => flag.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  const fontSize = await control.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  await expect(flag).toHaveCSS('height', `${fontSize}px`)
  await expect(flag).toHaveCSS('width', `${fontSize * aspectRatio}px`)
}

test('shows the browser language and remembers a selection on a 280 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Akce s listem' }).getByRole('button', { name: 'Další možnosti tisku' })).toBeVisible()
  const banner = page.getByRole('banner')
  const trigger = banner.getByRole('combobox', { name: 'Jazyk', exact: true })
  await expect(trigger).toHaveText('Čeština')
  await expect(trigger).toHaveAccessibleDescription('Čeština')
  await expect(trigger).toBeInViewport({ ratio: 1 })
  const bounds = (await trigger.boundingBox())!
  expect(bounds.x + bounds.width + 5, 'The focus outline fits inside the viewport').toBeLessThanOrEqual(280)
  await trigger.click()
  const list = page.getByRole('listbox', { name: 'Jazyk', exact: true })
  await expect(list).toBeInViewport({ ratio: 1 })
  const czech = list.getByRole('option', { name: 'Čeština', selected: true })
  const english = list.getByRole('option', { name: 'English', selected: false })
  await expect(czech).toHaveAttribute('lang', 'cs')
  await expect(english).toHaveAttribute('lang', 'en')
  await expectFlagSize(trigger, 3 / 2)
  await expectFlagSize(czech, 3 / 2)
  await expectFlagSize(english, 2)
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
  await expect(saved).toHaveText('English')
  await expect(saved).toHaveAccessibleDescription('English')
  await expect(saved.locator('img')).toHaveAttribute('src', englishFlag!)
  await expectFlagSize(saved, 2)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('Backup Code Printer')
})

test('opens the Czech service list and keeps typed text on Escape and Tab', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('combobox', { name: 'Název služby', exact: true })
  const list = page.getByRole('listbox')
  await page.getByRole('button', { name: 'Zobrazit služby', exact: true }).click()
  await expect(list).toBeVisible()
  await service.fill('Git')
  await expect(list.getByRole('option', { name: 'GitHub', exact: true })).toBeVisible()
  await service.press('ArrowDown')
  await service.press('Escape')
  await expect(list).toBeHidden()
  await expect(service).toBeFocused()
  await expect(service).toHaveValue('Git')

  await service.fill('Gmai')
  await expect(list.getByRole('option', { name: 'Google', exact: true })).toBeVisible()
  await service.press('ArrowDown')
  await service.press('Tab')
  await expect(list).toBeHidden()
  await expect(page.getByRole('textbox', { name: 'Označení účtu' })).toBeFocused()
  await expect(service).toHaveValue('Gmai')
})

test.describe('when the browser language is unsupported', () => {
  test.use({ locale: 'fr-FR' })

  test('starts in English and accepts a language change by keyboard', async ({ page }) => {
    await page.goto('/')
    const trigger = page.getByRole('combobox', { name: 'Language', exact: true })
    await expect(trigger).toHaveText('English')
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
    await expect(trigger).toHaveText('English')

    await trigger.press('Space')
    await expect(english).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const translated = page.getByRole('combobox', { name: 'Jazyk', exact: true })
    await expect(translated).toBeFocused()
    await expect(translated).toHaveText('Čeština')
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
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveText('English')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})
