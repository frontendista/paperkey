'use client'

import { Accessibility, Feedback, PointerActivationConstraints } from '@dnd-kit/dom'
import { RestrictToElement } from '@dnd-kit/dom/modifiers'
import { DragDropProvider, KeyboardSensor, PointerSensor } from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import { GripVertical, Layers, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@ui-sdk/react/button'
import { cn } from 'cn'
import { spring } from 'motion'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { countPill, iconButton, panel, panelFooter, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'
import type { Account } from '../types'
import { accountFavicon } from '../services'
import { AccountName } from './AccountName'
import { ServiceIcon } from './ServiceIcon'

const accountTitle = 'text-sm/normal font-[540]'
const accountDetail = 'block text-[13px] text-muted'
const rowMotion = {
  '--account-row-spring': String(spring({ keyframes: [0, 1], duration: 240, bounce: 0.22 })),
} as CSSProperties

const sortTransition = { duration: 150, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
const dragFeedback = Feedback.configure({ keyboardTransition: null, dropAnimation: { duration: 0 } })
const listBounds = [RestrictToElement.configure({ element: ({ source }) => source?.element?.closest('ul') ?? null })]
const sensors = [
  PointerSensor.configure({ activationConstraints: () => [new PointerActivationConstraints.Distance({ value: 4 })] }),
  KeyboardSensor,
]

interface AccountActions {
  editingId: string | null
  hasDraft: boolean
  edit: (account: Account) => void
  remove: (id: string) => void
}

interface RowProps extends AccountActions {
  account: Account
  index: number
  canReorder: boolean
  keyboardDrag: boolean
}

function AccountRow({ account, index, canReorder, keyboardDrag, editingId, hasDraft, edit, remove }: RowProps) {
  const { t } = useTranslation()
  const { ref, handleRef, isDragSource } = useSortable({
    id: account.id, index, disabled: !canReorder, transition: keyboardDrag ? null : sortTransition,
  })
  const name = [account.service, account.identifier].filter(Boolean).join(' · ')
  const editLabel = t('edit', { name })
  return <li ref={ref} className={cn('account-row relative isolate flex items-center gap-1 rounded-md bg-ink/[0.075] py-1 pe-1.5',
    canReorder ? 'ps-1' : 'ps-2.5', isDragSource && 'bg-selected shadow-md ring-1 ring-control-line')}>
    <Button ref={handleRef} hidden={!canReorder} disabled={!canReorder} aria-label={t('reorder', { name })} aria-roledescription={t('dragHandle')}
      className={cn(iconButton, 'w-6 touch-none cursor-grab active:cursor-grabbing')}>
      <GripVertical size={16} aria-hidden="true" />
    </Button>
    <span className="me-1 shrink-0"><ServiceIcon src={accountFavicon(account)} /></span>
    <AccountName service={account.service} identifier={account.identifier} name={name} />
    <span className="account-row-count pointer-events-none mx-1 shrink-0 font-mono text-[11px]/normal whitespace-nowrap text-muted">
      {account.format === 'single' ? t('singleValue') : t('codeCount', { count: account.codes.length })}
    </span>
    <div className="account-row-actions flex shrink-0 gap-1">
      {hasDraft && editingId !== account.id
        ? <ConfirmButton label={editLabel} icon={<Pencil size={16} aria-hidden="true" />} className={iconButton} title={t('discardTitle')} description={t('discardMessage')} confirm={t('discard')} onConfirm={() => edit(account)} />
        : <Button aria-label={editLabel} disabled={editingId === account.id} className={iconButton} onClick={() => edit(account)}><Pencil size={16} /></Button>}
      <ConfirmButton label={t('remove', {name})} className={iconButton} icon={<Trash2 size={16} aria-hidden="true" />} title={t('removeTitle')} description={t('removeMessage', {name})}
        confirm={t('removeAction')} onConfirm={() => remove(account.id)} />
    </div>
  </li>
}

interface Props extends AccountActions {
  accounts: Account[]
  valueCount: number
  reorder: (id: string, to: number) => void
}

export function AccountList({ accounts, valueCount, reorder, ...actions }: Props) {
  const { t, i18n } = useTranslation()
  const codeCount = accounts.reduce((sum, account) => sum + (account.format === 'single' ? 0 : account.codes.length), 0)
  const counts = [t('accountCount', { count: accounts.length })]
  if (codeCount || !valueCount) counts.push(t(valueCount ? 'backupCodeCount' : 'codeCount', { count: codeCount }))
  if (valueCount) counts.push(t('codeCount', { count: valueCount }))
  const [keyboardDrag, setKeyboardDrag] = useState(false)
  const accessibility = useMemo(() => Accessibility.configure({
    screenReaderInstructions: { draggable: t('reorderHelp') },
    announcements: {
      dragstart: ({ operation: { source } }) => isSortable(source) ? t('reorderStart', { position: source.index + 1 }) : undefined,
      dragover: ({ operation: { target } }) => isSortable(target) ? t('reorderPosition', { position: target.index + 1 }) : undefined,
      dragend: ({ canceled, operation: { source, target } }) => {
        if (canceled || !target) return t('reorderCanceled')
        if (isSortable(source)) return t('reorderDone', { position: source.index + 1 })
      },
    },
  } satisfies NonNullable<ConstructorParameters<typeof Accessibility>[1]>), [t])
  return <section className={cn(panel, 'hidden workspace:flex group-data-[view=accounts]/workspace:flex')} aria-labelledby="accounts-title">
    <header className={panelHeading}>
      <Layers size={18} />
      <h2 id="accounts-title" className={panelTitle}>{t('accounts')}</h2>
      <span className={countPill}>{accounts.length}</span>
    </header>
    {accounts.length ? <DragDropProvider key={i18n.resolvedLanguage} sensors={sensors} modifiers={listBounds} plugins={defaults => [...defaults, accessibility, dragFeedback]}
      onBeforeDragStart={({ operation }) => setKeyboardDrag(operation.activatorEvent instanceof KeyboardEvent)}
      onDragEnd={({ canceled, operation: { source, target } }) => {
        if (!canceled && target && isSortable(source) && source.initialIndex !== source.index) {
          reorder(String(source.id), source.index)
        }
      }}>
      <ul style={rowMotion} className={cn(scrollArea, 'm-2 grid grid-cols-1 content-start gap-1.5')}>
        {accounts.map((account, index) => <AccountRow key={account.id} account={account} index={index}
          canReorder={accounts.length > 1} keyboardDrag={keyboardDrag} {...actions} />)}
      </ul>
    </DragDropProvider> : <div className={cn(scrollArea, 'flex flex-1 flex-col items-center justify-center-safe gap-2.75 px-panel-x py-4 text-center')}>
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-subtle text-muted">
        <Layers size={19} />
      </div>
      <div><strong className={accountTitle}>{t('emptyAccounts')}</strong><p className={accountDetail}>{t('emptyAccountsHint')}</p></div>
    </div>}
    <footer className={panelFooter}>{counts.join(' · ')}</footer>
  </section>
}
