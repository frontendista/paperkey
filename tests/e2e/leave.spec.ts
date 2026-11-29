import { enterSheet, openSheet } from './open-sheet'
import { expect, test, type Dialog, type Page } from '@playwright/test'
import { holdFavicon, iconURL } from './favicon-provider'

test.use({ locale: 'en-US' })

const service = (page: Page) => page.getByRole('combobox', { name: 'Service name', exact: true })
const codes = (page: Page) => page.getByRole('textbox', { name: 'Recovery codes' })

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
  await expect(page.getByRole('dialog')).toBeHidden()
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

test('keeps the sheet dialog hidden while an accepted reload waits for the next document', async ({ page }) => {
  await openSheet(page)
  await addAccount(page)
  await page.evaluate(() => {
    document.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"]')) {
        sessionStorage.setItem('dialog-opened-during-reload', 'true')
      }
    })
  })
  await page.route(page.url(), async route => {
    await new Promise(resolve => setTimeout(resolve, 250))
    await route.continue()
  }, { times: 1 })
  await reloadSheet(page, true)
  expect(await page.evaluate(() => sessionStorage.getItem('dialog-opened-during-reload'))).toBeNull()
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('prompts on close only after adding codes and preserves the sheet on Stay and Leave', async ({ page }) => {
  await openSheet(page)
  await reloadSheet(page, false)
  await service(page).fill('Draft service')
  await codes(page).fill('EXAMPLE-DRAFT')
  await reloadSheet(page, false)
  await expect(codes(page)).toHaveValue('EXAMPLE-DRAFT')
  await page.getByRole('button', { name: 'Add account' }).click()
  await codes(page).click()
  await stayOnPage(page, 'close')
  await expect(codes(page)).toBeFocused()
  await page.keyboard.type('ANOTHER-DRAFT')
  await reloadSheet(page, true)
  await expect(page.getByRole('button', { name: 'Edit Draft service' })).toBeVisible()
  await expect(codes(page)).toHaveValue('ANOTHER-DRAFT')
})

test('keeps the guard until the user confirms sheet deletion', async ({ page }) => {
  await openSheet(page)
  await addAccount(page)
  await service(page).fill('Another draft')
  await stayOnPage(page)
  const remove = page.getByRole('navigation').getByRole('button', { name: 'Delete sheet' })
  const alert = page.getByRole('alertdialog', { name: 'Delete this sheet?' })
  await expect(remove.locator('.lucide-trash-2')).toBeVisible()
  await remove.click()
  const confirm = alert.getByRole('button', { name: 'Delete sheet', exact: true })
  await expect(alert.getByRole('heading').locator('.lucide-triangle-alert[aria-hidden="true"]')).toHaveCSS('color', 'rgb(255, 133, 139)')
  await expect(confirm).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(confirm.locator('.lucide-trash-2')).toBeVisible()
  await expect(alert.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await expect(service(page)).toHaveValue('Another draft')
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toBeVisible()

  await stayOnPage(page)
  await remove.click()
  await confirm.click()
  await expect(alert).toBeHidden()
  await enterSheet(page)
  await expect(service(page)).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toHaveCount(0)
  await reloadSheet(page, false)
  await expect(page.getByText('No accounts added yet')).toBeVisible()
})

test('keeps the Czech editor available when the user cancels history navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await openSheet(page, '/?previous')
  await openSheet(page)
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await addAccount(page)
  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await Promise.all([
    page.waitForEvent('dialog').then(async native => {
      expect(native.type()).toBe('beforeunload')
      await native.dismiss()
    }),
    // The English and Czech routes share one document. Go back to the previous document to trigger beforeunload.
    page.evaluate(() => window.history.go(-2)),
  ])
  await expect(page.getByRole('dialog')).toBeHidden()
  const remove = page.getByRole('navigation').getByRole('button', { name: 'Smazat list' })
  await remove.click()
  const confirmation = page.getByRole('alertdialog', { name: 'Smazat tento list?' })
  await expect(confirmation).toHaveAccessibleDescription('Smažete všechny položky z tohoto listu i rozepsané údaje ve formuláři.')
  await page.setViewportSize({ width: 280, height: 640 })
  const confirm = confirmation.getByRole('button', { name: 'Smazat list', exact: true })
  await expect(confirmation.getByRole('heading').locator('.lucide-triangle-alert')).toHaveCSS('color', 'rgb(180, 35, 45)')
  await expect(confirm).toHaveCSS('background-color', 'rgb(32, 29, 32)')
  await expect(confirm).toBeInViewport({ ratio: 1 })
  await confirmation.getByRole('button', { name: 'Zrušit' }).click()
  await expect(remove).toBeFocused()
  await expect(page).toHaveURL(/\/cs$/)
})

test('keeps the guard after a failed PDF download and releases it after a retry', async ({ page }) => {
  await openSheet(page)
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
  const options = page.getByRole('button', { name: 'More print options' })
  const download = page.getByRole('menuitem', { name: 'Download PDF' })
  await options.click()
  await download.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('The PDF could not be created.')
  await page.keyboard.press('Escape')
  await stayOnPage(page)
  await options.click()
  const file = page.waitForEvent('download')
  await download.click()
  expect((await file).suggestedFilename()).toBe('recovery-codes.pdf')
  await reloadSheet(page, false)
  await expect(page.getByRole('button', { name: 'Edit Test account' })).toBeVisible()
})

test('a late custom favicon keeps the leave prompt off after the user downloads the PDF', async ({ page, baseURL }) => {
  const host = 'download.paperkey-demo.com'
  const provider = await holdFavicon(page, baseURL!)
  await openSheet(page)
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
  await openSheet(page)
  await addAccount(page)
  const peer = await context.newPage()
  await openSheet(peer)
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
  await enterSheet(page)
  await expect(page.getByText('No accounts added yet')).toBeVisible()
  await reloadSheet(page, false)
})

test('an older PDF finishing after a new account arrives keeps the current sheet guarded', async ({ page, context }) => {
  await openSheet(page)
  await addAccount(page)
  const peer = await context.newPage()
  await openSheet(peer)
  await expect(peer.getByRole('button', { name: 'Edit Test account' })).toBeVisible()

  let release!: () => void
  const resume = new Promise<void>(resolve => { release = resolve })
  const font = /\/LiberationSans-Regular[^/]*\.ttf/
  await page.route(font, async route => {
    if (route.request().resourceType() === 'fetch') await resume
    await route.continue()
  })
  const fontRequest = page.waitForRequest(request => request.resourceType() === 'fetch' && font.test(request.url()))
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'More print options' }).click()
  await page.getByRole('menuitem', { name: 'Download PDF' }).click()
  try {
    await fontRequest
    await addAccount(peer, 'Other account')
    await expect(page.locator('li').filter({ hasText: 'Other account' })).toHaveCount(1)
  } finally { release() }
  await file
  await expect(page.getByRole('menu')).toBeHidden()
  await reloadSheet(page, true)
  await expect(page.getByRole('button', { name: 'Edit Other account' })).toBeVisible()
})
