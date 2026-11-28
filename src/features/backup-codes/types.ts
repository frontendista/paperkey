export interface Account {
  id: string
  service: string
  identifier: string
  codes: string[]
}

export interface Draft {
  service: string
  identifier: string
  text: string
  editingId: string | null
}

export interface SheetState {
  accounts: Account[]
  draft: Draft
}
