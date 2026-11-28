'use client'

import { Button } from '@ui-sdk/react/button'
import { useTranslation } from 'react-i18next'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { Icon } from '../../../components/ui/Icon'
import type { Account } from '../types'

interface Props {
  accounts: Account[]
  editingId: string | null
  hasDraft: boolean
  edit: (account: Account) => void
  remove: (id: string) => void
}

export function AccountList({ accounts, editingId, hasDraft, edit, remove }: Props) {
  const { t } = useTranslation()
  return <section className="panel accounts" aria-labelledby="accounts-title">
    <header className="panel-heading"><Icon name="stack" /><h2 id="accounts-title">{t('accounts')}</h2><span className="count-pill">{accounts.length}</span></header>
    {accounts.length ? <ul>{accounts.map(account => {
      const name = [account.service, account.identifier].filter(Boolean).join(' · ')
      const editLabel = t('edit', {name})
      return <li key={account.id}>
        <div className="account-icon"><Icon name="key" /></div>
        <div className="account-name"><strong>{account.service}</strong><span>{account.identifier || t('codeCount', {count: account.codes.length})}</span></div>
        <span className="account-count">{account.identifier && t('codeCount', {count: account.codes.length})}</span>
        {hasDraft && editingId !== account.id
          ? <ConfirmButton label={editLabel} className="icon-button" title={t('discardTitle')} description={t('discardMessage')} confirm={t('discard')} onConfirm={() => edit(account)}><Icon name="pencil" size={16} /></ConfirmButton>
          : <Button aria-label={editLabel} disabled={editingId === account.id} className="icon-button" onClick={() => edit(account)}><Icon name="pencil" size={16} /></Button>}
        <ConfirmButton label={t('remove', {name})} className="icon-button" title={t('removeTitle')} description={t('removeMessage', {name})}
          confirm={t('removeAction')} onConfirm={() => remove(account.id)}><Icon name="trash" size={16} /></ConfirmButton>
      </li>
    })}</ul> : <div className="account-empty"><div className="account-icon"><Icon name="stack" size={19} /></div>
      <div><strong>{t('emptyAccounts')}</strong><p>{t('emptyAccountsHint')}</p></div></div>}
  </section>
}
