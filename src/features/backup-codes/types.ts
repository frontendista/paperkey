export type EntryContent =
  | { format?: 'codes'; codes: string[] }
  | { format: 'single'; value: string; label?: string }

export function isSingleLine(value: unknown): value is string {
  return typeof value === 'string' && !/[\r\n]/u.test(value)
}

export type Account = EntryContent & {
  id: string
  service: string
  identifier: string
  website?: string
  favicon?: string
}

export interface Draft {
  service: string
  identifier: string
  text: string
  format?: EntryContent['format']
  value?: string
  label?: string
  editingId: string | null
  website?: string
}

export interface SheetState {
  accounts: Account[]
  draft: Draft
}
