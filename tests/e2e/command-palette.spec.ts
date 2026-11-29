import { expect, test } from '@playwright/test'
import { openSheet } from './open-sheet'
import { sheetMenu } from './sheet-menu'

test.use({ locale: 'en-US' })

for (const [platform, modifier] of [['MacIntel', 'Meta'], ['Win32', 'Control']]) {
  test(`opens the command palette with ${modifier}+K and returns to the editor`, async ({ page }) => {
    await page.addInitScript(platform => {
      Object.defineProperty(navigator, 'platform', { value: platform })
      Object.defineProperty(navigator, 'userAgent', { value: `Mozilla/5.0 (${platform})` })
    }, platform)
    await openSheet(page)
    const codes = page.getByRole('textbox', { name: 'Recovery codes' })
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox')
    const shortcut = `${modifier}+k`
    await codes.press(shortcut)
    await expect(search).toBeFocused()
    const groups = palette.getByRole('group')
    await expect(groups).toHaveCount(3)
    for (const [index, { name, options }] of [
      { name: 'Backup', options: ['Export backup', 'Import backup'] },
      { name: 'Appearance', options: ['Light theme', 'Language'] },
      { name: 'Actions', options: ['Lock this tab', 'Delete sheet'] },
    ].entries()) {
      const group = groups.nth(index)
      await expect(group).toHaveAccessibleName(name)
      await expect(group.getByRole('option')).toHaveText(options)
    }
    await expect(palette.getByRole('option', { name: 'Export backup' })).toBeDisabled()
    await expect(palette.getByRole('option', { name: 'Delete sheet' })).toBeDisabled()
    const searchBox = (await search.boundingBox())!
    await search.fill('xyzzy')
    await expect(palette.getByText('No results')).toBeVisible()
    await expect(groups).toHaveCount(0)
    expect((await search.boundingBox())!.y).toBe(searchBox.y)
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await search.press(shortcut)
    await expect(palette).toBeHidden()
    await expect(codes).toBeFocused()

    await sheetMenu(page).click()
    await page.keyboard.press(shortcut)
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(search).toBeFocused()
    await search.fill('light')
    await expect(groups).toHaveCount(1)
    await expect(groups).toHaveAccessibleName('Appearance')
    await search.press('Enter')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(sheetMenu(page)).toBeFocused()
    await page.keyboard.press(shortcut)
    await search.fill('dark')
    await search.press('Enter')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
}

test('opens the language subcommand, goes back, and applies a language', async ({ page }) => {
  await openSheet(page, '/en?from=palette#sheet')
  const shortcut = 'ControlOrMeta+k'
  await page.keyboard.press(shortcut)
  const search = page.getByRole('combobox', { name: 'Search commands' })
  await search.fill('lang')
  await search.press('Enter')
  const language = page.getByRole('dialog', { name: 'Language' })
  const languages = language.getByRole('combobox')
  await expect(languages).toBeFocused()
  await expect(language.getByRole('group')).toHaveCount(0)
  await expect(language.getByRole('option')).toHaveText(['English', 'Čeština'])
  await languages.press('Backspace')
  await expect(search).toHaveValue('lang')
  await search.press('Enter')
  await language.getByRole('button', { name: 'Back' }).click()
  await expect(search).toBeFocused()
  await search.press('Enter')
  await languages.press('ArrowDown')
  await languages.press('Enter')
  await expect(page).toHaveURL(/\/cs\?from=palette#sheet$/)
  await page.keyboard.press(shortcut)
  const palette = page.getByRole('dialog', { name: 'Paleta příkazů' })
  for (const name of ['Záloha', 'Vzhled', 'Akce']) {
    await expect(palette.getByRole('group', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('option', { name: 'Světlý motiv' })).toBeVisible()
  await page.getByRole('option', { name: 'Jazyk' }).click()
  const czech = page.getByRole('dialog', { name: 'Jazyk' })
  await expect(czech.getByRole('option', { name: 'Čeština' })).toHaveAttribute('aria-current', 'true')
  await czech.getByRole('button', { name: 'Zavřít' }).click()
  await expect(czech).toBeHidden()
})

test('runs export, import, delete confirmation, and lock from the palette', async ({ page }) => {
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill('DRAFT-TO-KEEP')
  const shortcut = 'ControlOrMeta+k'
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await codes.press(shortcut)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    palette.getByRole('option', { name: 'Export backup' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('paperkey-backup.paperkey')
  await expect(codes).toBeFocused()

  await codes.press(shortcut)
  await palette.getByRole('option', { name: 'Import backup' }).click()
  const restore = page.getByRole('dialog', { name: 'Import backup' })
  await expect(restore).toBeVisible()
  await page.keyboard.press(shortcut)
  await expect(palette).toBeHidden()
  await restore.getByRole('button', { name: 'Cancel' }).click()
  await expect(codes).toBeFocused()

  await codes.press(shortcut)
  await palette.getByRole('option', { name: 'Delete sheet' }).click()
  const cancel = page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(codes).toHaveValue('DRAFT-TO-KEEP')
  await expect(codes).toBeFocused()

  await codes.press(shortcut)
  await palette.getByRole('option', { name: 'Lock this tab' }).click()
  const unlock = page.getByRole('dialog', { name: 'Unlock your sheet' })
  await expect(unlock).toBeVisible()
  await page.keyboard.press(shortcut)
  await expect(palette).toBeHidden()
  await expect(unlock).toBeVisible()
})
