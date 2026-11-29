import { openSheet } from './open-sheet'
import { expect, test } from '@playwright/test'

test('UI-SDK selects the entry format and redacts the value and its label', { tag: '@dev-agent' }, async ({ page }) => {
  await openSheet(page)
  await expect(page.getByRole('radio', { name: 'Backup codes' })).toBeChecked()
  const agent = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent()
  }, '/tests/e2e/agent.ts')
  const select = await agent.evaluate(bridge => bridge.act({ steps: [
    { ref: 'Entry format', action: 'setValue', args: ['single'] },
  ] }))
  expect(select.ok).toBe(true)
  const fill = await agent.evaluate(bridge => bridge.act({ steps: [
    { ref: 'Label', action: 'setValue', args: ['Example private label'] },
    { ref: 'Value', action: 'setValue', args: ['EXAMPLE-PRIVATE-VALUE'] },
  ] }))
  expect(fill.ok).toBe(true)
  await agent.evaluate(bridge => bridge.act({ steps: [
    { ref: 'Value', action: 'setValue', args: ['FIRST\nSECOND'] },
  ] }))
  await expect(page.getByRole('textbox', { name: 'Value', exact: true })).toHaveValue('EXAMPLE-PRIVATE-VALUE')
  const snapshot = await agent.evaluate(bridge => bridge.snapshot())
  for (const label of ['Label', 'Value']) {
    expect(snapshot).toContainEqual(expect.objectContaining({ label, value: '[redacted]' }))
  }
  expect(JSON.stringify(snapshot)).not.toMatch(/Example private label|EXAMPLE-PRIVATE-VALUE/)
})

test('UI-SDK exposes editor and print actions and redacts service names and recovery codes', { tag: '@dev-agent' }, async ({ page }) => {
  const fixture = '/tests/e2e/agent.ts'
  await openSheet(page)
  await expect(page.getByRole('textbox', { name: 'Recovery codes' })).toBeEditable()
  const agent = await page.evaluateHandle(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    return createAgent()
  }, fixture)
  const result = await agent.evaluate(async bridge => {
    const labels = bridge.snapshot().filter(entry => !entry.offPage).map(entry => entry.label)
    const step = await bridge.act({ steps: [{ ref: 'Recovery codes', action: 'setValue', args: ['private-test-0000'] }] })
    return { labels, success: step.ok }
  })
  expect(result.labels).toEqual(expect.arrayContaining(['Service name', 'Account identifier', 'Recovery codes', 'Choose a file', 'Add account', 'Print', 'More print options']))
  expect(result.success).toBe(true)
  await expect(page.getByRole('textbox', { name: 'Recovery codes' })).toHaveValue('private-test-0000')
  await page.getByRole('button', { name: 'Show services' }).click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await expect(page.getByRole('option', { name: 'MEGA', exact: true })).toHaveCount(0)
  const matches = await agent.evaluate(bridge => bridge.query({ within: 'Service name', text: 'MEGA' }))
  expect(matches).toMatchObject([{ items: [{ label: 'MEGA', value: 'MEGA' }] }])
  const service = 'Private test service'
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill(service)
  const snapshot = await agent.evaluate(bridge => bridge.snapshot())
  expect(snapshot).toContainEqual(expect.objectContaining({
    component: 'autocomplete', label: 'Service name', value: '[redacted]',
  }))
  expect(snapshot).toContainEqual(expect.objectContaining({ label: 'Recovery codes', value: '[redacted]' }))
  expect(JSON.stringify(snapshot)).not.toContain(service)
  expect(JSON.stringify(snapshot)).not.toContain('private-test-0000')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Second service')
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill('TEST-SECOND')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  const handles = await agent.evaluate(bridge => bridge.snapshot().map(entry => entry.label))
  expect(handles).toEqual(expect.arrayContaining([`Reorder ${service}`, 'Reorder Second service']))
  await page.getByRole('button', { name: 'More print options', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Download PDF', exact: true })).toBeVisible()
  const options = await agent.evaluate(bridge => bridge.query({ within: 'More print options' }))
  expect(options).toMatchObject([{ items: [{ label: 'Download PDF' }] }])
})
