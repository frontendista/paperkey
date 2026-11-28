import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'

export function SessionInfo() {
  const { t } = useTranslation()
  return <Dialog>
    <DialogTrigger className="local-indicator" aria-label={t('privacy')}><i />{t('localSession')}</DialogTrigger>
    <DialogBackdrop className="dialog-backdrop" />
    <DialogContent className="confirm-dialog">
      <DialogTitle>{t('privacy')}</DialogTitle>
      <DialogDescription>{t('privacyDetails')}</DialogDescription>
      <DialogClose className="btn btn-dark">{t('close')}</DialogClose>
    </DialogContent>
  </Dialog>
}

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="printer" size={23} /></span><span>Paperkey</span></div>
}
