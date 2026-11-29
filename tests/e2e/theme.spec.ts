import { selectLanguage, sheetMenu, toggleTheme } from './sheet-menu'
import { enterSheet, openSheet } from './open-sheet'
import { expect, test, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

test.use({ locale: 'en-US', colorScheme: 'light' })

function themeToggle(page: Page, name = 'Light theme') {
  return page.getByRole('menuitem', { name, exact: true })
}

test('starts dark on a light OS and keeps the toggle state when the language changes', async ({ page }) => {
  await openSheet(page)
  await sheetMenu(page).click()
  const english = themeToggle(page)
  const banner = page.getByRole('banner')
  await expect(english).toBeInViewport()
  await expect(english.locator('.lucide-check')).toHaveCount(0)
  await expect(banner).toHaveCSS('color-scheme', 'dark')
  const darkBackground = await banner.evaluate(element => getComputedStyle(element).backgroundColor)

  await english.press('Space')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(banner).toHaveCSS('color-scheme', 'light')
  await expect(banner).not.toHaveCSS('background-color', darkBackground)

  await selectLanguage(page, 'Čeština')
  await sheetMenu(page).click()
  const czech = themeToggle(page, 'Tmavý motiv')
  await expect(czech.locator('.lucide-check')).toHaveCount(0)
  await czech.press('Enter')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(banner).toHaveCSS('background-color', darkBackground)
})

test('outlines the More actions button in both themes', async ({ page }) => {
  await openSheet(page)
  const more = sheetMenu(page)
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await toggleTheme(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const surface = await page.getByRole('banner').evaluate(el => getComputedStyle(el).backgroundColor)
    await expect(more).toHaveCSS('background-color', surface)
    await expect(more).toHaveCSS('border-top-style', 'solid')
    await expect(more).toHaveCSS('border-top-width', '1px')
    await expect(more).not.toHaveCSS('border-top-color', surface)
  }
})

test('remembers the theme on reload and synchronizes changes between tabs', async ({ page, context }) => {
  await openSheet(page)
  await toggleTheme(page)
  await page.reload()
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme', 'light')
  const other = await context.newPage()
  await openSheet(other)
  await sheetMenu(other).click()
  await themeToggle(other, 'Dark theme').click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await toggleTheme(page)
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('can change the theme for the current page when local storage is blocked', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage is blocked', 'SecurityError') },
    })
  })
  await openSheet(page)
  await sheetMenu(page).click()
  const toggle = themeToggle(page)
  await expect(toggle).toBeVisible()
  await toggle.click()
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(page.getByRole('banner')).toHaveCSS('color-scheme', 'light')
  await page.reload()
  await enterSheet(page)
  await sheetMenu(page).click()
  await expect(toggle).toBeVisible()
  expect(errors).toEqual([])
})

async function expectPrintedPaper(page: Page, code: string) {
  const bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
  try {
    const doc = await task.promise
    expect(doc.numPages).toBe(1)
    const sheet = await doc.getPage(1)
    const text = await sheet.getTextContent()
    const mark = text.items.find((item): item is TextItem => 'str' in item && item.str === code)
    expect(mark, 'Printed recovery code').toBeDefined()

    const viewport = sheet.getViewport({ scale: 1 })
    const factory = doc.canvasFactory as {
      create(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }
    }
    const { canvas, context } = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height))
    await sheet.render({ canvas, viewport }).promise
    expect(Array.from(context.getImageData(4, 4, 1, 1).data), 'Paper color').toEqual([255, 255, 255, 255])
    const { transform, width, height } = mark!
    const [left, baseline] = viewport.convertToViewportPoint(transform[4], transform[5])
    const ink = context.getImageData(left, baseline - height, width, height).data
    expect(ink.some((red, i) => i % 4 === 0 && Math.max(red, ink[i + 1], ink[i + 2]) < 90), 'Dark code ink').toBe(true)
  } finally {
    await task.destroy()
  }
}

for (const theme of ['dark', 'light']) {
  test(`keeps the preview and native print sheet on white paper in the ${theme} theme`, async ({ page }) => {
    await openSheet(page)
    if (theme === 'light') await toggleTheme(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const code = 'TEST-PAPER-0001'
    await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Paper test service')
    await page.getByRole('textbox', { name: 'Recovery codes' }).fill(code)
    await page.getByRole('button', { name: 'Add account', exact: true }).click()

    const paper = page.getByRole('group', { name: 'Recovery codes, Page 1 / 1', exact: true })
    await expect(paper).toBeVisible()
    await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(paper.getByText(code, { exact: true })).toHaveCSS('fill', 'rgb(32, 39, 32)')
    await expectPrintedPaper(page, code)
  })
}

test('UI-SDK can toggle the theme from the actions menu', { tag: '@dev-agent' }, async ({ page }) => {
  await openSheet(page)
  await sheetMenu(page).click()
  const toggle = themeToggle(page)
  await expect(toggle).toBeVisible()
  const action = await page.evaluate(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent().act({ steps: [{ ref: 'More actions', action: 'press', args: ['Light theme'] }] })
  }, '/tests/e2e/agent.ts')
  expect(action.ok, action.error?.message).toBe(true)
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(page.getByRole('banner')).toHaveCSS('color-scheme', 'light')
})
