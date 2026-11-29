import { openSheet } from './open-sheet'
import { expect, test, type Locator } from '@playwright/test'
import shared from '../../src/features/backup-codes/catalog/global.json' with { type: 'json' }
import british from '../../src/features/backup-codes/catalog/en.json' with { type: 'json' }
import czech from '../../src/features/backup-codes/catalog/cs.json' with { type: 'json' }

test.use({ locale: 'en-GB' })

const englishCatalog = [...shared, ...british]
const czechCatalog = [...shared, ...czech]
const maxMountedOptions = 32

function optionAt(list: Locator, position: number) {
  return list.locator(`[role="option"][aria-posinset="${position}"]`)
}

async function optionName(option: Locator): Promise<string> {
  const [row] = await option.ariaSnapshotJSON() as { name: string }[]
  return row.name
}

async function expectCatalog(list: Locator, catalog: { name: string; domain: string }[]) {
  const options = list.getByRole('option', { includeHidden: true })
  const expectedDomains = new Map(catalog.map(({ name, domain }) => [name, domain]))
  const names = new Set<string>()
  let nextPosition = 1
  while (nextPosition <= catalog.length) {
    await expect(optionAt(list, nextPosition)).toBeAttached()
    const rows = await options.evaluateAll(async nodes => Promise.all(nodes.map(async node => {
      const icon = node.querySelector('img')
      if (!icon || !icon.src.startsWith('data:image/png;base64,')) throw new Error(`Missing favicon for ${node.textContent}`)
      await icon.decode()
      if (!icon.naturalWidth || !icon.naturalHeight) throw new Error(`Empty favicon for ${node.textContent}`)
      return { position: Number(node.getAttribute('aria-posinset')), size: Number(node.getAttribute('aria-setsize')) }
    })))
    expect(rows.length).toBeLessThanOrEqual(maxMountedOptions)
    for (const { position, size } of rows) {
      expect(size).toBe(catalog.length)
      if (position < nextPosition) continue
      expect(position).toBe(nextPosition)
      const option = optionAt(list, position)
      const name = await optionName(option)
      const domain = expectedDomains.get(name)
      expect(domain, `Catalog domain for option "${name}"`).toBeDefined()
      await expect(option).toHaveAccessibleDescription(domain!)
      const domainText = option.getByText(domain!, { exact: true })
      await expect(domainText).toHaveCount(name === domain ? 2 : 1)
      await expect(domainText.last()).toBeVisible()
      names.add(name)
      nextPosition++
    }
    if (nextPosition <= catalog.length) await list.evaluate(el => el.scrollBy(0, el.clientHeight))
  }
  expect(names).toEqual(new Set(expectedDomains.keys()))
  expect(names.size).toBe(200)
  return names
}

async function expectDomainAlignment(list: Locator, examples: [string, string][]) {
  for (const [name, domain] of examples) {
    const option = list.getByRole('option', { name, exact: true })
    const label = option.getByText(name, { exact: true })
    const detail = option.getByText(domain, { exact: true })
    await expect(option).toBeInViewport({ ratio: 1 })
    await expect(option).toHaveAccessibleDescription(domain)
    await expect(label).toHaveCSS('font-weight', '500')
    const nameBox = (await label.boundingBox())!
    const domainBox = (await detail.boundingBox())!
    expect(nameBox.width).toBeGreaterThan(0)
    expect(domainBox.width).toBeGreaterThan(0)
    expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(domainBox.x)
    expect(nameBox.y + nameBox.height / 2).toBeCloseTo(domainBox.y + domainBox.height / 2, 0)
    const textRight = await detail.evaluate(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().right
    })
    const rowRight = await option.evaluate(el => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight))
    expect(textRight).toBeCloseTo(rowRight, 0)
  }
}

test('selects the last service with the pointer after scrolling', async ({ page }) => {
  await openSheet(page)
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  const last = optionAt(list, englishCatalog.length)
  await expect(list.getByRole('option', { name: 'Google', exact: true })).toBeInViewport()
  await expect(last).toHaveCount(0)
  await list.hover()
  await page.mouse.wheel(0, 20_000)
  await expect(last).toBeInViewport({ ratio: 1 })
  const name = await optionName(last)
  await last.click()
  await expect(service).toHaveValue(name)
  await expect(service).toBeFocused()
  await expect(list).toBeHidden()
})

test('keeps the active option in view when arrow keys cross virtual windows', async ({ page }) => {
  await openSheet(page)
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  await expect(service).toBeFocused()
  await expect(list).toHaveCSS('overscroll-behavior-y', 'none')
  for (const { key, presses, position, edge } of [
    { key: 'ArrowUp', presses: 1, position: englishCatalog.length, edge: 'bottom' },
    { key: 'ArrowDown', presses: 1, position: 1, edge: 'top' },
    { key: 'ArrowDown', presses: 80, position: 81, edge: 'bottom' },
    { key: 'ArrowUp', presses: 40, position: 41, edge: 'top' },
  ]) {
    for (let i = 0; i < presses; i++) await page.keyboard.press(key)
    const active = optionAt(list, position)
    await expect(active).toBeInViewport({ ratio: 1 })
    await expect(service).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!)
    await expect(service).toBeFocused()
    await expect(service).toHaveValue('')
    await expect.poll(() => list.evaluate((el, edge) => {
      const row = el.querySelector('[role="option"][aria-selected="true"]')!.getBoundingClientRect()
      const top = el.getBoundingClientRect().top + el.clientTop
      return edge === 'top' ? row.top - top : top + el.clientHeight - row.bottom
    }, edge)).toBeCloseTo(4, 1)
  }
  const name = await optionName(optionAt(list, 41))
  await page.keyboard.press('Enter')
  await expect(service).toHaveValue(name)
  await expect(list).toBeHidden()
})

test('returns to the first result when the filter changes or clears', async ({ page }) => {
  await openSheet(page)
  const service = page.getByRole('combobox', { name: 'Service name' })
  await page.getByRole('button', { name: 'Show services' }).click()
  const list = page.getByRole('listbox')
  const first = optionAt(list, 1)
  await expect(first).toBeInViewport()
  await list.evaluate(el => el.scrollTo(0, el.scrollHeight))
  await expect(optionAt(list, englishCatalog.length)).toBeInViewport()

  await service.fill('.com')
  await expect(first).toHaveAccessibleName('Google')
  await expect(first).toBeInViewport()
  const matchCount = Number(await first.getAttribute('aria-setsize'))
  expect(matchCount).toBeGreaterThan(maxMountedOptions)
  expect(matchCount).toBeLessThan(englishCatalog.length)
  await list.evaluate(el => el.scrollTo(0, el.scrollHeight))
  await expect(optionAt(list, matchCount)).toBeInViewport()

  await service.fill('')
  await expect(first).toBeInViewport()
  await expect(first).toHaveAttribute('aria-setsize', String(englishCatalog.length))
  await service.fill('Synthetic unmatched service')
  await expect(list.getByRole('option')).toHaveCount(0)
  await expect(page.getByText('No match. You can use the name you typed.')).toBeVisible()
  await service.press('Enter')
  await expect(service).toHaveValue('Synthetic unmatched service')
})

test('shows the catalog domains in both languages and keeps saved icons offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 760 })
  await openSheet(page)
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
  await expectDomainAlignment(list, [['Google', 'google.com'], ['GOV.UK One Login', 'account.gov.uk']])
  const englishNames = await expectCatalog(list, englishCatalog)
  const service = page.getByRole('combobox', { name: 'Service name' })
  await service.fill('Google Cloud')
  await expectDomainAlignment(list, [['Google', 'google.com']])
  await service.fill('TalkTalk')
  await expectDomainAlignment(list, [['TalkTalk', 'talktalk.co.uk']])
  await service.fill('')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 280, height: 640 })
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await page.getByRole('button', { name: 'Zobrazit služby' }).click()
  await expectDomainAlignment(list, [['Google', 'google.com'], ['Seznam.cz', 'seznam.cz']])
  const czechNames = await expectCatalog(list, czechCatalog)
  expect([...czechNames].filter(name => englishNames.has(name))).toHaveLength(180)
  const field = page.getByRole('combobox', { name: 'Název služby' })
  await field.fill('Steam')
  await expectDomainAlignment(list, [['Steam', 'steampowered.com']])
  await field.fill('seznam.cz')
  const seznam = list.getByRole('option', { name: 'Seznam.cz', exact: true })
  await expect(seznam).toBeInViewport()
  await expect(seznam).toHaveAttribute('aria-posinset', '1')
  await expect(seznam).toHaveAttribute('aria-setsize', '1')
  const icon = await seznam.locator('img').getAttribute('src')
  await seznam.click()
  await expect(field).toHaveValue('Seznam.cz')
  await expect(field.locator('..').locator('img')).toHaveAttribute('src', icon!)
  await page.setViewportSize({ width: 1280, height: 720 })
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
