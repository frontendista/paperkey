import { toggleTheme } from './sheet-menu'
import { openSheet } from './open-sheet'
import { expect, test } from '@playwright/test'

test.use({
  locale: 'en-US',
  viewport: { width: 1200, height: 440 },
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
})

test('drags the editor scrollbar to reveal the submit button', async ({ page }) => {
  await openSheet(page)
  const editor = page.getByRole('region', { name: 'Add an account' })
  const submit = editor.getByRole('button', { name: 'Add account', exact: true })
  await expect(submit).not.toBeInViewport()

  const form = editor.locator('form')
  const box = (await form.boundingBox())!
  const gutter = await form.evaluate((el: HTMLFormElement) => el.offsetWidth - el.clientWidth)
  expect(gutter).toBeGreaterThan(0)
  const x = box.x + box.width - gutter / 2
  await page.mouse.move(x, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(x, box.y + box.height - 10, { steps: 6 })
  await page.mouse.up()
  await expect(submit).toBeInViewport({ ratio: 1 })
  await expect(editor.getByRole('heading')).toBeInViewport({ ratio: 1 })
})

test('matches the scrollbar thumb to the theme and uses system scrollbars in forced colors', async ({ page }) => {
  await openSheet(page)
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.fill(Array.from({ length: 40 }, (_, i) => `TEST-${i}`).join('\n'))
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await toggleTheme(page)
    const border = await codes.evaluate(el => getComputedStyle(el).borderRightColor)
    await expect.poll(() => codes.evaluate(el => getComputedStyle(el, '::-webkit-scrollbar-thumb').backgroundColor))
      .toBe(border)
  }

  await page.emulateMedia({ forcedColors: 'active' })
  await expect(codes).toHaveCSS('scrollbar-color', 'auto')
  expect(await codes.evaluate(el => getComputedStyle(el, '::-webkit-scrollbar').width)).toBe('auto')
})
