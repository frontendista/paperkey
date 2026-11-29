'use client'

import { Layers, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@ui-sdk/react/button'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { countPill, iconButton, panel, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'
import type { Account } from '../types'
import { serviceFavicon } from '../services'
import { AccountName } from './AccountName'
import { ServiceIcon } from './ServiceIcon'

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
      <Layers size={18} />
      <h2 id="accounts-title" className={panelTitle}>{t('accounts')}</h2>
      <span className={countPill}>{accounts.length}</span>
    </header>
    {accounts.length ? <ul className={cn(scrollArea, 'grid grid-cols-1 content-start gap-1.5 p-2')}>{accounts.map(account => {
      const name = [account.service, account.identifier].filter(Boolean).join(' · ')
      const editLabel = t('edit', {name})
      return <li key={account.id} className="flex items-center gap-1 rounded-md bg-ink/[0.075] py-1 ps-2.5 pe-1.5">
        <span className="me-1 shrink-0"><ServiceIcon src={serviceFavicon(account.service)} /></span>
        <AccountName service={account.service} identifier={account.identifier} name={name} />
        <span className="mx-1 shrink-0 font-mono text-[11px]/normal whitespace-nowrap text-muted">{t('codeCount', {count: account.codes.length})}</span>
        {hasDraft && editingId !== account.id
          ? <ConfirmButton label={editLabel} className={iconButton} title={t('discardTitle')} description={t('discardMessage')} confirm={t('discard')} onConfirm={() => edit(account)}><Pencil size={16} /></ConfirmButton>
          : <Button aria-label={editLabel} disabled={editingId === account.id} className={iconButton} onClick={() => edit(account)}><Pencil size={16} /></Button>}
        <ConfirmButton label={t('remove', {name})} className={iconButton} title={t('removeTitle')} description={t('removeMessage', {name})}
          confirm={t('removeAction')} onConfirm={() => remove(account.id)}><Trash2 size={16} /></ConfirmButton>
      </li>
    })}</ul> : <div className={cn(scrollArea, 'flex flex-1 flex-col items-center justify-center-safe gap-2.75 px-panel-x py-4 text-center')}>
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-subtle text-muted">
        <Layers size={19} />
      </div>
      <div><strong className={accountTitle}>{t('emptyAccounts')}</strong><p className={accountDetail}>{t('emptyAccountsHint')}</p></div>
    </div>}
  </section>
}
