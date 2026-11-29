'use client'

import { Button } from '@ui-sdk/react/button'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { Icon } from '../../../components/ui/Icon'
import { countPill, iconButton, panel, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'
import type { Account } from '../types'

const accountTitle = 'text-sm/normal font-[540]'
const accountDetail = 'block text-[13px] text-muted'

interface Props {
  accounts: Account[]
  editingId: string | null
  hasDraft: boolean
  edit: (account: Account) => void
  remove: (id: string) => void
}

export function AccountList({ accounts, editingId, hasDraft, edit, remove }: Props) {
  const { t } = useTranslation()
  return <section className={cn(panel, 'hidden workspace:flex group-data-[view=accounts]/workspace:flex')} aria-labelledby="accounts-title">
    <header className={panelHeading}>
      <Icon name="stack" />
      <h2 id="accounts-title" className={panelTitle}>{t('accounts')}</h2>
      <span className={countPill}>{accounts.length}</span>
    </header>
    {accounts.length ? <ul className={scrollArea}>{accounts.map(account => {
      const name = [account.service, account.identifier].filter(Boolean).join(' · ')
      const editLabel = t('edit', {name})
      return <li key={account.id} className="flex items-center gap-1.75 border-t border-line px-panel-x py-4 first:border-t-0">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <strong className={accountTitle}>{account.service}</strong>
          {account.identifier && <span className={accountDetail}>{account.identifier}</span>}
          <span className="mt-0.75 block font-mono text-[11px]/[1.45] text-muted">{t('codeCount', {count: account.codes.length})}</span>
        </div>
        {hasDraft && editingId !== account.id
          ? <ConfirmButton label={editLabel} className={iconButton} title={t('discardTitle')} description={t('discardMessage')} confirm={t('discard')} onConfirm={() => edit(account)}><Icon name="pencil" size={16} /></ConfirmButton>
          : <Button aria-label={editLabel} disabled={editingId === account.id} className={iconButton} onClick={() => edit(account)}><Icon name="pencil" size={16} /></Button>}
        <ConfirmButton label={t('remove', {name})} className={iconButton} title={t('removeTitle')} description={t('removeMessage', {name})}
          confirm={t('removeAction')} onConfirm={() => remove(account.id)}><Icon name="trash" size={16} /></ConfirmButton>
      </li>
    })}</ul> : <div className={cn(scrollArea, 'flex items-center gap-2.75 px-panel-x py-4')}>
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#dce2d6] bg-[#f5f7f1] text-[#5f6b56]">
        <Icon name="stack" size={19} />
      </div>
      <div><strong className={accountTitle}>{t('emptyAccounts')}</strong><p className={accountDetail}>{t('emptyAccountsHint')}</p></div>
    </div>}
  </section>
}
