import { expect, test } from '@playwright/test'

test('UI-SDK exposes named editor controls and redacts recovery codes', async ({ page }) => {
  const fixture = '/tests/e2e/agent.ts'
  await page.goto('/')
  await expect(page.getByRole('textbox', { name: 'Recovery codes' })).toBeEditable()
  const result = await page.evaluate(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    const agent = createAgent()
    const labels = agent.snapshot().filter(entry => !entry.offPage).map(entry => entry.label)
    const step = await agent.act({ steps: [{ ref: 'Recovery codes', action: 'setValue', args: ['private-test-0000'] }] })
    return { labels, success: step.ok, snapshot: JSON.stringify(agent.snapshot()) }
  }, fixture)
  expect(result.labels).toEqual(expect.arrayContaining(['Service name', 'Account identifier', 'Recovery codes', 'Add account', 'Download PDF']))
  expect(result.success).toBe(true)
  await expect(page.getByRole('textbox', { name: 'Recovery codes' })).toHaveValue('private-test-0000')
  expect(result.snapshot).not.toContain('private-test-0000')
  expect(result.snapshot).toContain('[redacted]')
})
