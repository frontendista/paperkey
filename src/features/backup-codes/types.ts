export interface Account {
  id: string
  service: string
  identifier: string
  codes: string[]
  website?: string
  favicon?: string
}

export interface Draft {
  service: string
  identifier: string
  text: string
  editingId: string | null
  website?: string
}

export interface SheetState {
  accounts: Account[]
  draft: Draft
}
