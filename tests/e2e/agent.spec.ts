import { expect, test } from '@playwright/test'

test('UI-SDK exposes editor and print actions and redacts recovery codes', { tag: '@dev-agent' }, async ({ page }) => {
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
    return { labels, success: step.ok, snapshot: JSON.stringify(bridge.snapshot()) }
  })
  expect(result.labels).toEqual(expect.arrayContaining(['Service name', 'Account identifier', 'Recovery codes', 'Add account', 'Print', 'More print options']))
  expect(result.success).toBe(true)
  await expect(page.getByRole('textbox', { name: 'Recovery codes' })).toHaveValue('private-test-0000')
  expect(result.snapshot).not.toContain('private-test-0000')
  expect(result.snapshot).toContain('[redacted]')

  await page.getByRole('textbox', { name: 'Service name' }).fill('Test service')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('button', { name: 'More print options', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Download PDF', exact: true })).toBeVisible()
  const options = await agent.evaluate(bridge => bridge.query({ within: 'More print options' }))
  expect(options).toMatchObject([{ items: [{ label: 'Download PDF' }] }])
})
