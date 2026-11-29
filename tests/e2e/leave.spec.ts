import { expect, test, type Dialog, type Page } from '@playwright/test'
import { holdFavicon, iconURL } from './favicon-provider'

test.use({ locale: 'en-US' })

const service = (page: Page) => page.getByRole('combobox', { name: 'Service name', exact: true })
const codes = (page: Page) => page.getByRole('textbox', { name: 'Recovery codes' })
const leaveDialog = (page: Page) => page.getByRole('dialog', { name: 'Download this sheet before leaving?' })

async function addAccount(page: Page, name = 'Test account') {
  await service(page).fill(name)
  await codes(page).fill('EXAMPLE-' + name)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
}

async function stayOnPage(page: Page, attempt: 'close' | 'reload' = 'reload') {
  await Promise.all([
    page.waitForEvent('dialog', { timeout: 5000 }).then(async native => {
      expect(native.type()).toBe('beforeunload')
      await native.dismiss()
    }),
    attempt === 'close' ? page.close({ runBeforeUnload: true }) : page.evaluate(() => { window.location.reload() }),
  ])
  const dialog = leaveDialog(page)
  await expect(dialog).toBeVisible()
  return dialog
}

async function reloadSheet(page: Page, expectPrompt: boolean) {
  // A trusted click gives even a freshly restored page permission to show the native prompt.
  await service(page).click()
  const prompts: string[] = []
  const accept = (dialog: Dialog) => {
    prompts.push(dialog.type())
    return dialog.accept()
  }
  page.on('dialog', accept)
  try { await page.reload() } finally { page.off('dialog', accept) }
  expect(prompts).toEqual(expectPrompt ? ['beforeunload'] : [])
  await expect(service(page)).toBeEditable()
}

test('prompts on close only after adding codes and preserves the sheet on Stay and Leave', async ({ page }) => {
  await page.goto('/')
  await reloadSheet(page, false)
  await service(page).fill('Draft service')
  await codes(page).fill('EXAMPLE-DRAFT')
  await reloadSheet(page, false)
  await expect(codes(page)).toHaveValue('EXAMPLE-DRAFT')
  await page.getByRole('button', { name: 'Add account' }).click()
  await codes(page).click()
  const dialog = await stayOnPage(page, 'close')
  const keep = dialog.getByRole('button', { name: 'Keep editing' })
  await expect(keep).toBeFocused()
  await expect(dialog).toHaveAccessibleDescription('Download a PDF to keep a copy of the current recovery codes.')
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Delete sheet' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(keep).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(codes(page)).toBeFocused()
  await reloadSheet(page, true)
  await expect(page.getByRole('button', { name: 'Edit Draft service' })).toBeVisible()
  await expect(leaveDialog(page)).toBeHidden()
})

test('requires confirmation to erase the sheet and draft, and returns focus to the editor', async ({ page }) => {
  await page.goto('/')
  await addAccount(page)
  await service(page).fill('Another draft')
  const dialog = await stayOnPage(page)
  const remove = dialog.getByRole('button', { name: 'Delete sheet' })
  const alert = page.getByRole('alertdialog', { name: 'Delete this sheet?' })
  await expect(dialog.getByRole('heading').locator('.lucide-triangle-alert[aria-hidden="true"]')).toHaveCSS('color', 'rgb(255, 133, 139)')
  await expect(remove.locator('.lucide-trash-2')).toBeVisible()
  await remove.click()
  const confirm = alert.getByRole('button', { name: 'Delete sheet', exact: true })
  await expect(alert.getByRole('heading').locator('.lucide-triangle-alert[aria-hidden="true"]')).toHaveCSS('color', 'rgb(255, 133, 139)')
  await expect(confirm).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(confirm.locator('.lucide-trash-2')).toBeVisible()
  await expect(alert.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(service(page)).toHaveValue('Another draft')
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toBeVisible()

  await stayOnPage(page)
  await remove.click()
  await confirm.click()
  await expect(alert).toBeHidden()
  await expect(dialog).toBeHidden()
  await expect(service(page)).toBeFocused()
  await expect(service(page)).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toHaveCount(0)
  await reloadSheet(page, false)
  await expect(page.getByText('No accounts added yet')).toBeVisible()
})

test('offers the Czech recovery actions after the user stays on a history navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/?previous')
  await page.goto('/')
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await addAccount(page)
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await Promise.all([
    page.waitForEvent('dialog').then(async native => {
      expect(native.type()).toBe('beforeunload')
      await native.dismiss()
    }),
    page.evaluate(() => window.history.back()),
  ])
  const title = 'Stáhnout list před odchodem?'
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: 'Pokračovat v úpravách' })).toBeFocused()
  for (const name of ['Stáhnout PDF', 'Smazat list']) {
    await expect(dialog.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  }
  const remove = dialog.getByRole('button', { name: 'Smazat list' })
  await expect(dialog.getByRole('heading').locator('.lucide-triangle-alert')).toHaveCSS('color', 'rgb(180, 35, 45)')
  await expect(remove).toHaveCSS('color', 'rgb(104, 98, 104)')
  await remove.click()
  const confirmation = page.getByRole('alertdialog', { name: 'Smazat tento list?' })
  await expect(confirmation).toHaveAccessibleDescription('Smažete všechny účty a záložní kódy z tohoto listu i rozepsané údaje ve formuláři.')
  await page.setViewportSize({ width: 280, height: 640 })
  const confirm = confirmation.getByRole('button', { name: 'Smazat list', exact: true })
  await expect(confirmation.getByRole('heading').locator('.lucide-triangle-alert')).toHaveCSS('color', 'rgb(180, 35, 45)')
  await expect(confirm).toHaveCSS('background-color', 'rgb(32, 29, 32)')
  await expect(confirm).toBeInViewport({ ratio: 1 })
  await confirmation.getByRole('button', { name: 'Zrušit' }).click()
  await dialog.getByRole('button', { name: 'Pokračovat v úpravách' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('combobox', { name: 'Jazyk' })).toBeFocused()
  await expect(page).toHaveURL(/\/$/)
})

test('UI-SDK exposes the leave dialog and its Keep editing action', { tag: '@dev-agent' }, async ({ page }) => {
  await page.goto('/')
  await addAccount(page)
  const dialog = await stayOnPage(page)
  const result = await page.evaluate(async url => {
    const { createAgent } = await import(url) as typeof import('./agent')
    const agent = createAgent()
    return agent.act({ steps: [{ ref: 'Download this sheet before leaving?', action: 'press', args: ['Keep editing'] }] })
  }, '/tests/e2e/agent.ts')
  expect(result.ok).toBe(true)
  await expect(dialog).toBeHidden()
})

test('keeps the guard after a failed dialog download and releases it after a retry', async ({ page }) => {
  await page.goto('/')
  await addAccount(page)
  await page.evaluate(() => {
    const createURL = URL.createObjectURL
    URL.createObjectURL = blob => {
      if (blob instanceof Blob && blob.type === 'application/pdf') {
        URL.createObjectURL = createURL
        throw new Error('Test PDF failure')
      }
      return createURL(blob)
    }
  })
  const dialog = await stayOnPage(page)
  const download = dialog.getByRole('button', { name: 'Download PDF' })
  await download.click()
  await expect(dialog.getByRole('alert')).toContainText('The PDF could not be created.')
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await stayOnPage(page)
  const file = page.waitForEvent('download')
  await download.click()
  expect((await file).suggestedFilename()).toBe('recovery-codes.pdf')
  await expect(dialog).toBeHidden()
  await reloadSheet(page, false)
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toBeVisible()
})

test('a late custom favicon keeps the leave prompt off after the user downloads the PDF', async ({ page, baseURL }) => {
  const host = 'download.paperkey-demo.com'
  const provider = await holdFavicon(page, baseURL!)
  await page.goto('/')
  try {
    await addAccount(page, host)
    await expect.poll(() => provider.requests).toEqual([iconURL(host)])
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: 'More print options' }).click()
    await page.getByRole('menuitem', { name: 'Download PDF' }).click()
    await file
  } finally {
    provider.release()
  }
  const icon = page.getByRole('region', { name: 'Accounts on sheet' }).locator('img')
  await expect(icon).toHaveAttribute('src', /^data:image\/png;base64,/)
  await reloadSheet(page, false)
  await expect(icon).toHaveAttribute('src', /^data:image\/png;base64,/)
})

test('a menu download survives draft changes from another tab and a saved edit arms the guard again', async ({ page, context }) => {
  await page.goto('/')
  await addAccount(page)
  const peer = await context.newPage()
  await peer.goto('/')
  const edit = peer.getByRole('button', { name: 'Edit Test account' })
  await expect(edit).toBeVisible()
  async function downloadFromMenu() {
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: 'More print options' }).click()
    await page.getByRole('menuitem', { name: 'Download PDF' }).click()
    await file
  }
  await downloadFromMenu()
  await codes(peer).fill('EXAMPLE-DRAFT-ONLY')
  await expect(codes(page)).toHaveValue('EXAMPLE-DRAFT-ONLY')
  await reloadSheet(page, false)
  await expect(codes(page)).toHaveValue('EXAMPLE-DRAFT-ONLY')
  await downloadFromMenu()
  await edit.click()
  await peer.getByRole('button', { name: 'Replace draft' }).click()
  await codes(peer).fill('EXAMPLE-CHANGED')
  await peer.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('region', { name: 'Sheet preview' })).toContainText('EXAMPLE-CHANGED')
  await reloadSheet(page, true)
  await service(page).click()
  await stayOnPage(page)
  await peer.getByRole('button', { name: 'Delete sheet' }).click()
  await peer.getByRole('alertdialog', { name: 'Delete this sheet?' }).getByRole('button', { name: 'Delete sheet' }).click()
  await expect(leaveDialog(page)).toBeHidden()
  await reloadSheet(page, false)
})

test('an older PDF finishing after a new account arrives keeps the current sheet guarded', async ({ page, context }) => {
  await page.goto('/')
  await addAccount(page)
  const peer = await context.newPage()
  await peer.goto('/')
  await expect(peer.getByRole('button', { name: 'Edit Test account' })).toBeVisible()
  const dialog = await stayOnPage(page)

  let release!: () => void
  const resume = new Promise<void>(resolve => { release = resolve })
  const font = /\/LiberationSans-Regular[^/]*\.ttf/
  await page.route(font, async route => {
    if (route.request().resourceType() === 'fetch') await resume
    await route.continue()
  })
  const fontRequest = page.waitForRequest(request => request.resourceType() === 'fetch' && font.test(request.url()))
  const file = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download PDF' }).click()
  try {
    await fontRequest
    await expect(dialog.getByRole('button', { name: 'Preparing PDF' })).toHaveAttribute('aria-busy', 'true')
    await addAccount(peer, 'Other account')
    await expect(page.locator('li').filter({ hasText: 'Other account' })).toHaveCount(1)
  } finally { release() }
  await file
  await expect(dialog.getByRole('button', { name: 'Download PDF' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await reloadSheet(page, true)
  await expect(page.getByRole('button', { name: 'Edit Other account' })).toBeVisible()
})
