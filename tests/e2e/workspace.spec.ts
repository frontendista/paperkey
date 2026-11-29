import { openSheet } from './open-sheet'
import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ locale: 'en-US' })

const pagePadding = 8
const frameBorder = 1
const contentInset = pagePadding + frameBorder

async function expectWorkspaceFrame(page: Page) {
  const frame = page.getByRole('banner').locator('..')
  const { width, height } = page.viewportSize()!
  expect(await frame.boundingBox()).toEqual({
    x: pagePadding, y: pagePadding, width: width - 2 * pagePadding, height: height - 2 * pagePadding,
  })
  await expect(frame).toHaveCSS('border-width', `${frameBorder}px`)
  await expect(frame).toHaveCSS('border-radius', '12px')
}

async function expectNoPageScroll(page: Page) {
  const root = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    x: window.scrollX,
    y: window.scrollY,
  }))
  expect(root).toEqual({ ...page.viewportSize(), x: 0, y: 0 })
}

function top(locator: Locator) {
  return locator.evaluate(element => element.getBoundingClientRect().top)
}

test('aligns optional labels with field errors and restores the label after correction', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 })
  await openSheet(page)
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const editor = page.getByRole('region', { name: 'Přidat účet' })
  await editor.getByRole('combobox', { name: 'Název služby' }).fill('Team calendar')
  const identifier = editor.getByRole('textbox', { name: 'Označení účtu' })
  const website = editor.getByRole('textbox', { name: 'Web', exact: true })
  const optional = editor.getByText('Nepovinné', { exact: true })
  await expect(optional).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)

  async function expectRightAligned(message: Locator, input: Locator) {
    const edge = await message.evaluate(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().right
    })
    const box = (await input.boundingBox())!
    expect(edge).toBeCloseTo(box.x + box.width, 0)
  }
  await expectRightAligned(optional.first(), identifier)
  await expectRightAligned(optional.last(), website)
  await website.fill('localhost')
  const before = await website.boundingBox()
  await editor.getByRole('button', { name: 'Přidat účet' }).click()
  const error = 'Zadejte veřejnou doménu webu nebo nechte pole prázdné.'
  await expect(website).toHaveAccessibleDescription(error)
  await expectRightAligned(editor.getByRole('alert').filter({ hasText: error }), website)
  await expect(optional).toHaveCount(1)
  await expect(identifier).toHaveAccessibleDescription('Nepovinné')
  expect(await website.boundingBox()).toEqual(before)
  await website.fill('')
  await expect(website).toHaveAccessibleDescription('Nepovinné')
  await expect(optional).toHaveCount(2)
  await expectRightAligned(optional.last(), website)
})

test('disables overscroll on both axes for the page, nested scroll areas, and dialogs', async ({ page }) => {
  await openSheet(page)
  await expect(page.locator('html')).toHaveCSS('overscroll-behavior', 'none')
  const editor = page.getByRole('region', { name: 'Add an account' })
  await expect(editor.locator('form')).toHaveCSS('overscroll-behavior', 'none')
  await expect(editor.getByRole('textbox', { name: 'Recovery codes' })).toHaveCSS('overscroll-behavior', 'none')

  await page.getByRole('button', { name: 'Backups', exact: true }).click()
  await expect(page.getByRole('menu')).toHaveCSS('overscroll-behavior', 'none')
  await page.getByRole('menuitem', { name: 'Import backup' }).click()
  await expect(page.getByRole('dialog', { name: 'Import backup' })).toHaveCSS('overscroll-behavior', 'none')
})

test('fills the editor height with the textarea and keeps controls still during validation', async ({ page }) => {
  await openSheet(page)
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const editor = page.getByRole('region', { name: 'Přidat účet' })
  const service = editor.getByRole('combobox', { name: 'Název služby', exact: true })
  const identifier = editor.getByRole('textbox', { name: 'Označení účtu' })
  const codes = editor.getByRole('textbox', { name: 'Záložní kódy' })
  const add = editor.getByRole('button', { name: 'Přidat účet' })
  const bounds = () => Promise.all([service, identifier, codes, add].map(control => control.boundingBox()))

  for (const width of [1440, 896, 320]) {
    await page.setViewportSize({ width, height: 740 })
    await page.reload()
    await expect(codes).toBeEditable()
    await page.evaluate(() => document.fonts.ready)
    const initialHeight = (await codes.boundingBox())!.height
    await page.setViewportSize({ width, height: 920 })
    expect((await codes.boundingBox())!.height - initialHeight).toBeCloseTo(180, 0)
    await expect(add).toBeInViewport({ ratio: 1 })
    const addBox = (await add.boundingBox())!
    const codesBox = (await codes.boundingBox())!
    expect(addBox.x).toBeCloseTo(codesBox.x, 0)
    expect(addBox.width).toBeCloseTo(codesBox.width, 0)

    const before = await bounds()
    await add.click()
    await expect(service).toBeFocused()
    await expect(codes).toHaveAccessibleDescription('Zadejte alespoň jeden záložní kód.')
    for (const [label, error] of [
      ['Název služby', 'Zadejte název služby.'],
      ['Záložní kódy', 'Zadejte alespoň jeden záložní kód.'],
    ]) {
      const heading = (await editor.getByText(label, { exact: true }).and(editor.locator('label')).boundingBox())!
      const alert = (await editor.getByRole('alert').filter({ hasText: error }).boundingBox())!
      expect(alert.x).toBeGreaterThan(heading.x + heading.width)
      expect(alert.y).toBeLessThan(heading.y + heading.height)
    }
    expect(await bounds()).toEqual(before)
    await codes.fill('TEST-1234')
    await expect(editor.getByRole('alert')).toHaveCount(1)
    expect(await bounds()).toEqual(before)
    await codes.fill('')
    await page.evaluate(() => navigator.locks.request('backup-code-printer.sheet.v1', () => {}))
  }
})

test('centers the empty account state between its header and footer and shows the sample sheet', async ({ page }) => {
  await openSheet(page)
  const accounts = page.getByRole('region', { name: 'Accounts on sheet' })
  const preview = page.getByRole('region', { name: 'Sheet preview' })
  await expect(preview.getByText('Add an account to fill your sheet.')).toHaveCount(0)
  await expect(preview.getByText('Layout preview')).toBeVisible()

  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 })
    if (width === 320) await page.getByRole('radio', { name: 'Accounts', exact: true }).click()
    const footer = (await accounts.locator('footer').boundingBox())!
    const header = (await accounts.locator('header').boundingBox())!
    const icon = (await accounts.locator('svg').last().locator('..').boundingBox())!
    const text = (await accounts.getByText('Accounts you add will appear here.').boundingBox())!
    const centerX = header.x + header.width / 2
    expect(icon.x + icon.width / 2).toBeCloseTo(centerX, 0)
    expect(text.x + text.width / 2).toBeCloseTo(centerX, 0)
    const topGap = icon.y - (header.y + header.height)
    const bottomGap = footer.y - (text.y + text.height)
    expect(topGap).toBeCloseTo(bottomGap, 0)
  }
})

async function addTestAccounts(page: Page) {
  await openSheet(page)
  for (const service of ['First account', 'Second account']) {
    await page.getByRole('combobox', { name: 'Service name', exact: true }).fill(service)
    await page.getByRole('textbox', { name: 'Recovery codes' }).fill('TEST-1234')
    await page.getByRole('button', { name: 'Add account', exact: true }).click()
  }
}

function actionVisibility(row: Locator) {
  return row.locator('.account-row-actions').getByRole('button').evaluateAll(buttons =>
    buttons.map(button => button.checkVisibility({ opacityProperty: true })),
  )
}

test('separates saved account rows with a visible background and a gap in both themes', async ({ page }) => {
  await addTestAccounts(page)
  const panel = page.getByRole('region', { name: 'Accounts on sheet' })
  const rows = panel.getByRole('listitem')
  await expect(rows).toHaveCount(2)
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Dark theme' }).click()
    const panelColor = await panel.evaluate(element => getComputedStyle(element).backgroundColor)
    for (const row of await rows.all()) {
      await expect(row).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(row).not.toHaveCSS('background-color', panelColor)
      await expect(row).toHaveCSS('border-bottom-width', '0px')
    }
    const first = (await rows.first().boundingBox())!
    expect(await top(rows.last())).toBeGreaterThan(first.y + first.height)
  }
})

test('reveals the actions inside the hovered or keyboard-focused account row', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await addTestAccounts(page)
  const rows = page.getByRole('region', { name: 'Accounts on sheet' }).getByRole('listitem')
  const first = rows.first()
  const second = rows.last()
  const highlight = () => first.evaluate(row => getComputedStyle(row, '::before').opacity)
  const positions = () => first.getByText('1 code', { exact: true }).or(first.locator('.account-row-actions button'))
    .evaluateAll(elements => elements.map(element => element.getBoundingClientRect().x))

  await expect.poll(() => actionVisibility(first)).toEqual([false, false])
  const bounds = await first.boundingBox()
  const idlePositions = await positions()
  await first.getByText('First account', { exact: true }).hover()
  await expect.poll(() => actionVisibility(first)).toEqual([true, true])
  await expect.poll(highlight).toBe('1')
  await expect.poll(() => actionVisibility(second)).toEqual([false, false])
  const hoverPositions = await positions()
  for (const [index, start] of idlePositions.entries()) {
    expect(start - hoverPositions[index]).toBeGreaterThan(8)
  }
  expect(await first.boundingBox()).toEqual(bounds)
  await first.getByRole('button', { name: 'Remove First account' }).hover()
  await expect.poll(() => actionVisibility(first)).toEqual([true, true])

  await page.getByRole('heading', { name: 'Accounts on sheet' }).hover()
  await expect.poll(() => actionVisibility(first)).toEqual([false, false])
  await expect.poll(highlight).toBe('0')
  await expect.poll(positions).toEqual(idlePositions)
  await first.getByRole('button', { name: 'Remove First account' }).focus()
  await page.keyboard.press('Tab')
  await expect(second.getByRole('button', { name: 'Reorder Second account' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(second.getByRole('button', { name: 'Edit Second account' })).toBeFocused()
  await expect.poll(() => actionVisibility(second)).toEqual([true, true])
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Service name', exact: true })).toHaveValue('Second account')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await first.hover()
  await expect.poll(() => actionVisibility(first)).toEqual([true, true])
  expect(await first.evaluate(row => row.getAnimations({ subtree: true }).length)).toBe(0)
})

test('keeps the list padding visible when an account is dragged past any edge', async ({ page }) => {
  await addTestAccounts(page)
  const list = page.getByRole('region', { name: 'Accounts on sheet' }).getByRole('list')
  const handle = list.getByRole('button', { name: 'Reorder First account' })
  const grip = (await handle.boundingBox())!
  const rows = list.getByRole('listitem')
  const first = (await rows.first().boundingBox())!
  const last = (await rows.last().boundingBox())!
  const right = first.x + first.width
  const bottom = last.y + last.height
  const dragged = page.locator('.account-row[data-dnd-dragging]')
  const x = grip.x + grip.width / 2
  const y = grip.y + grip.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 6)
  await expect(dragged).toBeVisible()

  await page.mouse.move(first.x - 80, first.y - 40, { steps: 8 })
  await expect.poll(() => top(dragged)).toBeCloseTo(first.y, 0)
  expect((await dragged.boundingBox())!.x).toBeCloseTo(first.x, 0)

  await page.mouse.move(right, bottom + 60, { steps: 12 })
  await expect.poll(async () => {
    const row = (await dragged.boundingBox())!
    return row.y + row.height
  }).toBeCloseTo(bottom, 0)
  const row = (await dragged.boundingBox())!
  expect(row.x + row.width).toBeCloseTo(right, 0)

  await page.mouse.move(x, last.y + last.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(list.locator('li strong')).toHaveText(['Second account', 'First account'])
})

test('Escape cancels a keyboard reorder and keeps focus on the handle', async ({ page }) => {
  await addTestAccounts(page)
  const list = page.getByRole('region', { name: 'Accounts on sheet' })
  const handle = list.getByRole('button', { name: 'Reorder First account' })
  await expect(handle).toHaveAccessibleDescription(/Press Space to pick up/)
  await handle.press('Space')
  await expect(handle).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Position 2.', { exact: true })).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Reorder canceled.', { exact: true })).toBeAttached()
  await expect(list.locator('li strong')).toHaveText(['First account', 'Second account'])
  await expect(handle).toBeFocused()
})

test.describe('touch input', () => {
  test.use({ hasTouch: true })

  test('shows both account actions before the first tap', async ({ page }) => {
    await addTestAccounts(page)
    const row = page.getByRole('region', { name: 'Accounts on sheet' }).getByRole('listitem').first()
    await expect.poll(() => actionVisibility(row)).toEqual([true, true])
    await row.getByRole('button', { name: 'Remove First account' }).tap()
    await expect(page.getByRole('alertdialog')).toBeVisible()
  })

  test('reorders accounts with a touch drag on a narrow screen', async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await addTestAccounts(page)
    await page.getByRole('radio', { name: 'Accounts', exact: true }).tap()
    const list = page.getByRole('region', { name: 'Accounts on sheet' })
    const start = (await list.getByRole('button', { name: 'Reorder First account' }).boundingBox())!
    const end = (await list.getByRole('button', { name: 'Reorder Second account' }).boundingBox())!
    const session = await context.newCDPSession(page)
    const x = start.x + start.width / 2
    const y = start.y + start.height / 2
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 6 }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: end.y + end.height / 2 }] })
    await expect(page.getByText('Position 2.', { exact: true })).toBeAttached()
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(list.locator('li strong')).toHaveText(['Second account', 'First account'])
  })
})

test('keeps the three wide-screen panels and header actions in place while each panel scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSheet(page)

  const banner = page.getByRole('banner')
  const actions = ['Print', 'More print options', 'Delete sheet'].map(name => banner.getByRole('button', { name, exact: true }))
  for (const action of actions) await expect(action).toBeInViewport({ ratio: 1 })

  const editor = page.getByRole('region', { name: 'Add an account' })
  const preview = page.getByRole('region', { name: 'Sheet preview' })
  const accounts = page.getByRole('region', { name: 'Accounts on sheet' })
  const service = editor.getByRole('combobox', { name: 'Service name', exact: true })
  const rows = accounts.getByRole('listitem')
  for (let index = 1; index <= 12; index++) {
    await service.fill(`Test service ${index}`)
    await editor.getByRole('textbox', { name: 'Account identifier' }).fill(`user-${index}@example.test`)
    await editor.getByRole('textbox', { name: 'Recovery codes' }).fill(`TEST-${index}-ONE\nTEST-${index}-TWO`)
    await editor.getByRole('button', { name: 'Add account', exact: true }).click()
  }
  await expect(rows).toHaveCount(12)
  await page.setViewportSize({ width: 1440, height: 420 })
  await expect(page.getByRole('radio', { name: 'Editor', exact: true })).toBeHidden()
  await expectWorkspaceFrame(page)
  await expectNoPageScroll(page)

  const panels = [editor, preview, accounts]
  const footers = panels.map(panel => panel.locator('footer'))
  const link = footers[0].getByRole('link', { name: 'frontendista.cz' })
  await expect(link).toHaveAttribute('href', 'https://frontendista.cz')
  await expect(footers[1]).toHaveText(/^Page 1 of \d+$/)
  await expect(footers[2]).toHaveText('12 accounts · 24 codes')
  const footerTop = await top(footers[0])
  const bounds = await Promise.all(panels.map(panel => panel.evaluate(element => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return { left, right, top, bottom }
  })))
  const [editorBox, previewBox, accountsBox] = bounds
  expect(editorBox.left).toBe(contentInset)
  expect(editorBox.right).toBe(previewBox.left)
  expect(previewBox.right).toBe(accountsBox.left)
  expect(accountsBox.right).toBeCloseTo(1440 - contentInset, 1)
  const bannerBottom = await banner.evaluate(element => element.getBoundingClientRect().bottom)
  for (const box of bounds) {
    expect(box.top).toBe(bannerBottom)
    expect(box.bottom).toBe(420 - contentInset)
  }

  const headings = panels.map(panel => panel.getByRole('heading', { level: 2 }))
  const headingTops = await Promise.all(headings.map(top))
  const content = [service, preview.getByRole('group', { name: /^Recovery codes, Page 1/ }), rows.first()]
  for (const [index, panel] of panels.entries()) {
    await panel.hover()
    const before = await Promise.all(content.map(top))
    await page.mouse.wheel(0, 600)
    await expect.poll(() => top(content[index]), { message: `Wheel scroll moves content in ${panel}` })
      .toBeLessThan(before[index] - 10)
    for (const [other, marker] of content.entries()) {
      if (other !== index) expect(await top(marker), `Unexpected scroll in ${panels[other]}`).toBe(before[other])
    }
    expect(await Promise.all(headings.map(top))).toEqual(headingTops)
    for (const footer of footers) {
      expect(await top(footer)).toBe(footerTop)
      await expect(footer).toBeInViewport({ ratio: 1 })
    }
    for (const heading of headings) await expect(heading).toBeInViewport({ ratio: 1 })
    await expectNoPageScroll(page)
  }
  for (const action of actions) {
    await expect(action).toBeInViewport({ ratio: 1 })
    await expect(action).toBeEnabled()
  }
})

test('switches between narrow-screen views and keeps the unsaved draft', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await openSheet(page)
  const switcher = page.getByRole('radiogroup', { name: 'Workspace' })
  await expectWorkspaceFrame(page)
  const views = [
    ['Editor', 'Add an account', 'frontendista.cz'],
    ['Preview', 'Sheet preview', '210 × 297 mm'],
    ['Accounts', 'Accounts on sheet', '0 accounts · 0 codes'],
  ]
  async function expectView(selected: string) {
    for (const [name, panel, footer] of views) {
      await expect(switcher.getByRole('radio', { name, exact: true })).toBeChecked({ checked: name === selected })
      const region = page.getByRole('region', { name: panel })
      if (name === selected) {
        await expect(region.getByRole('heading', { name: panel })).toBeInViewport({ ratio: 1 })
        await expect(region.locator('footer')).toHaveText(footer)
        await expect(region.locator('footer')).toBeInViewport({ ratio: 1 })
        const bounds = await region.boundingBox()
        const top = await switcher.evaluate(element => element.getBoundingClientRect().bottom)
        expect(bounds).toEqual({ x: contentInset, y: top, width: 375 - 2 * contentInset, height: 667 - top - contentInset })
      } else await expect(region).toBeHidden()
    }
    await expectNoPageScroll(page)
  }

  await expectView('Editor')
  const service = page.getByRole('combobox', { name: 'Service name', exact: true })
  const identifier = page.getByRole('textbox', { name: 'Account identifier' })
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await service.fill('Unsaved test service')
  await identifier.fill('draft@example.test')
  await codes.fill('TEST-DRAFT-ONE\nTEST-DRAFT-TWO')

  const preview = switcher.getByRole('radio', { name: 'Preview', exact: true })
  await preview.click()
  await expectView('Preview')
  await preview.press('ArrowRight')
  await expectView('Accounts')
  await switcher.getByRole('radio', { name: 'Editor', exact: true }).click()
  await expectView('Editor')
  await expect(service).toHaveValue('Unsaved test service')
  await expect(identifier).toHaveValue('draft@example.test')
  await expect(codes).toHaveValue('TEST-DRAFT-ONE\nTEST-DRAFT-TWO')
})
