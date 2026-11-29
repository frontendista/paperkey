import { expect, test } from '@playwright/test'

test.use({ locale: 'en-US' })

test('shows subdued placeholders and full-contrast entered text in both themes', async ({ page }) => {
  await page.goto('/')
  const fields = page.getByRole('region', { name: 'Add an account' }).getByRole('textbox')
  await expect(fields).toHaveCount(3)
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Dark theme' }).click()
    for (const field of await fields.all()) {
      await field.fill('EXAMPLE')
      const contrast = await field.evaluate(el => {
        function luminance(rgb: string) {
          const [r, g, b] = rgb.match(/[\d.]+/g)!.map(value => {
            const v = Number(value) / 255
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const style = getComputedStyle(el)
        const background = luminance(style.backgroundColor)
        function ratio(color: string) {
          const text = luminance(color)
          return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05)
        }
        return { placeholder: ratio(getComputedStyle(el, '::placeholder').color), entered: ratio(style.color) }
      })
      expect(contrast.placeholder).toBeGreaterThanOrEqual(4.5)
      expect(contrast.placeholder).toBeLessThan(contrast.entered / 2)
    }
  }
})

test('pastes a provider list from the clipboard and keeps ambiguous lines intact', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await codes.focus()
  await page.evaluate(() => navigator.clipboard.writeText('GitHub recovery codes\n1. 0012-0034\n2. 0000 4567\n  free  form  '))
  await page.keyboard.press('ControlOrMeta+v')
  await expect(codes).toHaveValue('0012-0034\n0000 4567\n  free  form  ')
})

test('validates, edits and removes accounts without changing other rows', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('textbox', { name: 'Service name' })
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  const add = page.getByRole('button', { name: 'Add account', exact: true })
  const paper = page.getByRole('region', { name: 'Sheet preview' })
  await add.click()
  await expect(service).toBeFocused()
  await expect(page.getByText('Enter the service name.')).toBeVisible()
  await service.fill('Demo One')
  await add.click()
  await expect(codes).toBeFocused()
  await expect(page.getByText('Enter at least one recovery code.')).toBeVisible()
  await codes.fill(' 0000-0021 \n\nzero  0001')
  await add.click()
  await expect(paper.getByText('0000-0021')).toBeVisible()
  await service.fill('Demo Two')
  await codes.fill('2345-6789')
  await add.click()
  await expect(paper.getByText('2 accounts')).toBeVisible()
  await page.getByRole('button', { name: 'Edit Demo One' }).click()
  await expect(codes).toHaveValue(' 0000-0021 \nzero  0001')
  await codes.fill('replacement')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(paper.getByText('replacement')).toBeVisible()
  await expect(paper.getByText('2345-6789')).toBeVisible()
  await expect(paper.getByText('0000-0021')).toHaveCount(0)
  await page.getByRole('button', { name: 'Enlarge preview' }).click()
  await expect(page.getByRole('dialog').getByText('replacement')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Enlarge preview' })).toBeFocused()
  await page.getByRole('button', { name: 'Remove Demo Two' }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(paper.getByText('2 accounts')).toBeVisible()
  await page.getByRole('button', { name: 'Remove Demo Two' }).click()
  await page.getByRole('button', { name: 'Remove account', exact: true }).click()
  await expect(paper.getByText('1 account')).toBeVisible()
  await expect(paper.getByText('replacement')).toBeVisible()
})

test('keeps a new draft when the user cancels an edit or a clear', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('textbox', { name: 'Service name' })
  const codes = page.getByRole('textbox', { name: 'Recovery codes' })
  await service.fill('Demo')
  await codes.fill('01234567')
  await page.getByRole('button', { name: 'Add account' }).click()
  await service.fill('New draft')
  await page.getByRole('button', { name: 'Edit Demo' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(service).toHaveValue('New draft')
  await page.getByRole('button', { name: 'Clear session' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(service).toHaveValue('New draft')
  await page.getByRole('button', { name: 'Edit Demo' }).click()
  await page.getByRole('button', { name: 'Replace draft' }).click()
  await expect(service).toHaveValue('Demo')
  await expect(codes).toHaveValue('01234567')
})

test('keeps the account details and actions on one line as the list width changes', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 650 })
  await page.goto('/')
  const service = 'Example service'
  const identifier = 'alexander@example.test'
  const name = `${service} · ${identifier}`
  const secret = 'private-test-0123'
  const add = page.getByRole('button', { name: 'Add account', exact: true })
  await page.getByRole('textbox', { name: 'Service name' }).fill('Solo')
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill('CODE-2')
  await add.click()
  await page.getByRole('textbox', { name: 'Service name' }).fill(service)
  await page.getByRole('textbox', { name: 'Account identifier' }).fill(identifier)
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill(secret)
  await add.click()
  await page.getByRole('radio', { name: 'Accounts', exact: true }).click()
  const list = page.getByRole('region', { name: 'Accounts on sheet' })
  const solo = list.getByRole('listitem').filter({ hasText: 'Solo' })
  const row = list.getByRole('listitem').filter({ hasText: service })
  const edit = row.getByRole('button', { name: `Edit ${name}`, exact: true })
  const remove = row.getByRole('button', { name: `Remove ${name}`, exact: true })
  const trigger = row.getByRole('button', { name, exact: true })
  const tooltip = page.getByRole('tooltip', { name, exact: true })
  await expect(trigger).toHaveCount(0)
  await expect(row).toHaveCSS('border-top-width', '0px')

  await page.setViewportSize({ width: 320, height: 650 })
  await expect(solo.getByRole('button', { name: 'Edit Solo', exact: true })).toBeInViewport()
  await expect(solo.getByRole('button')).toHaveCount(2)
  const fields = [row.getByText(service, { exact: true }), row.getByText(identifier, { exact: true }), row.getByText('1 code'), edit, remove]
  const rowBox = (await row.boundingBox())!
  let previousRight = rowBox.x
  for (const field of fields) {
    await expect(field).toBeInViewport({ ratio: 1 })
    const box = (await field.boundingBox())!
    expect(box.y).toBeLessThan(rowBox.y + rowBox.height / 2)
    expect(box.y + box.height).toBeGreaterThan(rowBox.y + rowBox.height / 2)
    expect(box.x).toBeGreaterThanOrEqual(previousRight)
    previousRight = box.x + box.width
  }
  await solo.getByRole('button', { name: 'Remove Solo', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await expect(tooltip).toHaveText(name)
  await expect(tooltip).toBeInViewport({ ratio: 1 })
  await expect(tooltip).not.toContainText(secret)
  await page.keyboard.press('Escape')
  await expect(tooltip).toBeHidden()
  await page.keyboard.press('Tab')
  await expect(edit).toBeFocused()
  await trigger.hover()
  await expect(tooltip).toBeVisible()
  await page.setViewportSize({ width: 800, height: 650 })
  await expect(trigger).toHaveCount(0)
  await expect(tooltip).toBeHidden()
})

test('fits a narrow screen in Czech with large account names', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 })
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  const service = 'Žluťoučký'.repeat(12)
  await page.getByRole('textbox', { name: 'Název služby' }).fill(service)
  const identifier = 'x'.repeat(64) + '@' + ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(55), 'test'].join('.')
  await page.getByRole('textbox', { name: 'Označení účtu' }).fill(identifier)
  await page.getByRole('textbox', { name: 'Záložní kódy' }).fill('0001-0023\n0045-0067')
  await page.getByRole('button', { name: 'Přidat účet', exact: true }).click()
  await page.getByRole('radio', { name: 'Náhled', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Náhled listu' }).getByText('2 kódy')).toBeVisible()
  await page.getByRole('radio', { name: 'Účty', exact: true }).click()
  const list = page.getByRole('region', { name: 'Účty na listu' })
  const name = `${service} · ${identifier}`
  await expect(list.getByText(identifier, { exact: true })).toBeVisible()
  await list.getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole('tooltip', { name, exact: true })).toBeInViewport({ ratio: 1 })
  await list.getByRole('button', { name: `Upravit ${name}`, exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Název služby' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Označení účtu' })).toHaveValue(identifier)
  const options = page.getByRole('button', { name: 'Další možnosti tisku', exact: true })
  await options.click()
  await expect(page.getByRole('menuitem', { name: 'Stáhnout PDF', exact: true })).toBeInViewport({ ratio: 1 })
  await page.getByRole('textbox', { name: 'Název služby' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
  for (const width of [320, 376, 768, 833, 896]) {
    await page.setViewportSize({ width, height: 650 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(options).toBeInViewport({ ratio: 1 })
  }
})
