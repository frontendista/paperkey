import type { ReactNode } from 'react'
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from '@ui-sdk/react/alert-dialog'
import { useTranslation } from 'react-i18next'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle } from './styles'

interface Props {
  children: ReactNode
  label?: string
  disabled?: boolean
  className: string
  title: string
  description: string
  confirm: string
  onConfirm: () => void
}

export function ConfirmButton({ children, label, disabled, className, title, description, confirm, onConfirm }: Props) {
  const { t } = useTranslation()
  return <AlertDialog>
    <AlertDialogTrigger aria-label={label} disabled={disabled} className={className}>{children}</AlertDialogTrigger>
    <AlertDialogBackdrop className={dialogBackdrop} />
    <AlertDialogContent className={dialogContent}>
      <AlertDialogTitle className={dialogTitle}>{title}</AlertDialogTitle>
      <AlertDialogDescription className={dialogDescription}>{description}</AlertDialogDescription>
      <div className="flex justify-end gap-2">
        <AlertDialogClose className={button()}>{t('cancel')}</AlertDialogClose>
        <AlertDialogClose className={button({ tone: 'dark' })} value="confirm" data-agent-confirm={description} onClick={onConfirm}>{confirm}</AlertDialogClose>
      </div>
    </AlertDialogContent>
  </AlertDialog>
}
