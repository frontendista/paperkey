import type { Page } from '@playwright/test'

export function sheetMenu(page: Page) {
  return page.getByRole('button', { name: /^(More actions|Další akce)$/ })
}

export async function openLanguageMenu(page: Page) {
  await sheetMenu(page).click()
  await page.getByRole('menuitem', { name: /^(Language|Jazyk)$/ }).click()
  return page.getByRole('dialog', { name: /^(Language|Jazyk)$/ })
}

export async function selectLanguage(page: Page, name: 'English' | 'Čeština') {
  const dialog = await openLanguageMenu(page)
  await dialog.getByRole('option', { name, exact: true }).click()
}

export async function toggleTheme(page: Page) {
  await sheetMenu(page).click()
  await page.getByRole('menuitem', { name: /^(Dark theme|Light theme|Tmavý motiv|Světlý motiv)$/ }).click()
}

export async function openDeleteDialog(page: Page) {
  await sheetMenu(page).click()
  await page.getByRole('menuitem', { name: /^(Delete sheet|Smazat list)$/ }).click()
}
