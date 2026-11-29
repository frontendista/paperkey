import { expect, test, type Locator } from '@playwright/test'

test.use({ locale: 'en-GB' })

const catalogSize = 200
const maxMountedOptions = 32

function optionAt(list: Locator, position: number) {
  return list.locator(`[role="option"][aria-posinset="${position}"]`)
}

async function readCatalog(list: Locator) {
  const options = list.getByRole('option', { includeHidden: true })
  const names: string[] = []
  while (names.length < catalogSize) {
    await expect(optionAt(list, names.length + 1)).toBeAttached()
    const rows = await options.evaluateAll(async nodes => Promise.all(nodes.map(async node => {
      const name = node.textContent!.trim()
      const icon = node.querySelector('img')
      if (!icon || !icon.src.startsWith('data:image/png;base64,')) throw new Error(`Missing favicon for ${name}`)
      await icon.decode()
      if (!icon.naturalWidth || !icon.naturalHeight) throw new Error(`Empty favicon for ${name}`)
      return { name, position: Number(node.getAttribute('aria-posinset')), size: Number(node.getAttribute('aria-setsize')) }
    })))
    expect(rows.length).toBeLessThanOrEqual(maxMountedOptions)
    for (const { name, position, size } of rows) {
      expect(size).toBe(catalogSize)
      if (position === names.length + 1) names.push(name)
      else expect(name).toBe(names[position - 1])
    }
    if (names.length < catalogSize) await list.evaluate(el => el.scrollBy(0, el.clientHeight))
  }
  return names
}

test('selects the last service with the pointer after scrolling', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  const last = optionAt(list, catalogSize)
  await expect(list.getByRole('option', { name: 'Google', exact: true })).toBeInViewport()
  await expect(last).toHaveCount(0)
  await list.hover()
  await page.mouse.wheel(0, 20_000)
  await expect(last).toBeInViewport({ ratio: 1 })
  const name = await last.innerText()
  await last.click()
  await expect(service).toHaveValue(name)
  await expect(service).toBeFocused()
  await expect(list).toBeHidden()
})

test('keeps the active option in view when arrow keys cross virtual windows', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  await expect(service).toBeFocused()
  for (const { key, presses, position } of [
    { key: 'ArrowDown', presses: 80, position: 80 },
    { key: 'ArrowUp', presses: 40, position: 40 },
  ]) {
    for (let i = 0; i < presses; i++) await page.keyboard.press(key)
    const active = optionAt(list, position)
    await expect(active).toBeInViewport({ ratio: 1 })
    await expect(service).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!)
    await expect(service).toBeFocused()
  }
  const name = await optionAt(list, 40).innerText()
  await page.keyboard.press('Enter')
  await expect(service).toHaveValue(name)
  await expect(list).toBeHidden()
})

test('returns to the first result when the filter changes or clears', async ({ page }) => {
  await page.goto('/')
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  const first = optionAt(list, 1)
  await expect(first).toBeInViewport()
  await list.evaluate(el => el.scrollTo(0, el.scrollHeight))
  await expect(optionAt(list, catalogSize)).toBeInViewport()

  await service.fill('.com')
  await expect(first).toHaveAccessibleName('Google')
  await expect(first).toBeInViewport()
  const matchCount = Number(await first.getAttribute('aria-setsize'))
  expect(matchCount).toBeGreaterThan(maxMountedOptions)
  expect(matchCount).toBeLessThan(catalogSize)
  await list.evaluate(el => el.scrollTo(0, el.scrollHeight))
  await expect(optionAt(list, matchCount)).toBeInViewport()

  await service.fill('')
  await expect(first).toBeInViewport()
  await expect(first).toHaveAttribute('aria-setsize', String(catalogSize))
  await service.fill('Synthetic unmatched service')
  await expect(list.getByRole('option')).toHaveCount(0)
  await expect(page.getByText('No match. You can use the name you typed.')).toBeVisible()
})

test('switches between 200 local suggestions per language and keeps saved icons offline', async ({ page, context }) => {
  await page.goto('/')
  const picker = page.getByRole('button', { name: 'Show services' })
  await expect(picker).toBeVisible()
  const remote: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.origin !== new URL(page.url()).origin) remote.push(url.href)
  })
  await context.setOffline(true)
  await picker.click()
  const list = page.getByRole('listbox')
  const english = await readCatalog(list)
  expect(new Set(english).size).toBe(200)
  expect(english).toContain('Google')
  expect(english).toContain('GOV.UK One Login')
  expect(english).not.toContain('Seznam.cz')
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await page.getByRole('button', { name: 'Zobrazit služby' }).click()
  const czech = await readCatalog(list)
  expect(new Set(czech).size).toBe(200)
  expect(czech.filter(name => english.includes(name))).toHaveLength(180)
  expect(czech).toContain('Seznam.cz')
  expect(czech).not.toContain('GOV.UK One Login')
  const field = page.getByRole('combobox', { name: 'Název služby' })
  await field.fill('seznam.cz')
  const seznam = list.getByRole('option', { name: 'Seznam.cz', exact: true })
  await expect(seznam).toBeInViewport()
  await expect(seznam).toHaveAttribute('aria-posinset', '1')
  await expect(seznam).toHaveAttribute('aria-setsize', '1')
  const icon = await seznam.locator('img').getAttribute('src')
  await seznam.click()
  await expect(field).toHaveValue('Seznam.cz')
  await expect(field.locator('..').locator('img')).toHaveAttribute('src', icon!)
  await page.getByRole('textbox', { name: 'Záložní kódy' }).fill('TEST-1234')
  await page.getByRole('button', { name: 'Přidat účet', exact: true }).click()
  await page.getByRole('combobox', { name: 'Jazyk' }).click()
  await page.getByRole('option', { name: 'English' }).click()
  const saved = page.getByRole('region', { name: 'Accounts on sheet' })
  await expect(saved.getByText('Seznam.cz', { exact: true })).toBeVisible()
  await expect(saved.locator('img')).toHaveAttribute('src', icon!)
  await page.getByRole('combobox', { name: 'Service name' }).fill('unlisted-service.example')
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill('TEST-5678')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await expect(saved.getByText('unlisted-service.example')).toBeVisible()
  await expect(saved.getByRole('listitem').filter({ hasText: 'unlisted-service.example' }).locator('img')).toHaveCount(0)
  expect(remote).toEqual([])
})
