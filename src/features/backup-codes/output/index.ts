import type { SheetPage } from './paper'

export { paginateSheet } from './layout'
export { SheetPreview, PrintDocument } from './SheetPreview'
export type { SheetPage } from './paper'

export async function downloadSheet(pages: SheetPage[]): Promise<void> {
  if (pages.length === 0) return
  const { savePdf } = await import('./pdf')
  await savePdf(pages)
}
