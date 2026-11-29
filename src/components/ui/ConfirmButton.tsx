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

export function ConfirmButton({ icon, children, label, tooltip, disabled, className, ...confirmation }: Props) {
  return <AlertDialog>
    <ButtonTooltip text={tooltip}>
      <AlertDialogTrigger aria-label={label} disabled={disabled} focusableWhenDisabled={Boolean(tooltip)} className={className}>{icon}{children}</AlertDialogTrigger>
    </ButtonTooltip>
    <ConfirmDialogContent icon={icon} {...confirmation} />
  </AlertDialog>
}

type ContentProps = Pick<Props, 'title' | 'description' | 'confirm' | 'onConfirm' | 'icon'> & {
  finalFocus?: () => HTMLElement | null
}

export function ConfirmDialogContent({ title, description, confirm, onConfirm, icon, finalFocus }: ContentProps) {
  const { t } = useTranslation()
  return <>
    <AlertDialogBackdrop className={dialogBackdrop} />
    <AlertDialogContent className={dialogContent} finalFocus={finalFocus}>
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
  </>
}
