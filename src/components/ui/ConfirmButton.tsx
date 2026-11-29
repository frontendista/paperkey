import type { ReactNode } from 'react'
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from '@ui-sdk/react/alert-dialog'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from './ButtonTooltip'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle, dialogWarningIcon } from './styles'

interface Props {
  icon: ReactNode
  children?: ReactNode
  label?: string
  tooltip?: string
  disabled?: boolean
  className: string
  title: string
  description: string
  confirm: string
  onConfirm: () => void
}

export function ConfirmButton({ icon, children, label, tooltip, disabled, className, title, description, confirm, onConfirm }: Props) {
  const { t } = useTranslation()
  return <AlertDialog>
    <ButtonTooltip text={tooltip}>
      <AlertDialogTrigger aria-label={label} disabled={disabled} focusableWhenDisabled={Boolean(tooltip)} className={className}>{icon}{children}</AlertDialogTrigger>
    </ButtonTooltip>
    <AlertDialogBackdrop className={dialogBackdrop} />
    <AlertDialogContent className={dialogContent}>
      <AlertDialogTitle className={dialogTitle}>
        <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />{title}
      </AlertDialogTitle>
      <AlertDialogDescription className={dialogDescription}>{description}</AlertDialogDescription>
      <div className="flex flex-wrap justify-end gap-2 max-[20rem]:flex-col">
        <AlertDialogClose className={button()}>{t('cancel')}</AlertDialogClose>
        <AlertDialogClose className={button({ tone: 'dark' })} value="confirm" data-agent-confirm={description} onClick={onConfirm}>
          {icon}{confirm}
        </AlertDialogClose>
      </div>
    </AlertDialogContent>
  </AlertDialog>
}
