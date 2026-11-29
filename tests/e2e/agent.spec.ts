import { expect, test } from '@playwright/test'

test('UI-SDK exposes editor and print actions and redacts service names and recovery codes', { tag: '@dev-agent' }, async ({ page }) => {
  const fixture = '/tests/e2e/agent.ts'
  await page.goto('/')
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
