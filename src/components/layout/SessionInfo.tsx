import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'

export function SessionInfo({ available, saving, saved }: { available: boolean; saving: boolean; saved: boolean }) {
  const { t } = useTranslation()
  let status: 'saved' | 'localSession' | 'saving' | 'tabOnly' = saved ? 'saved' : 'localSession'
  if (saving) status = 'saving'
  if (!available) status = 'tabOnly'
  return <Dialog>
    <DialogTrigger className="local-indicator" data-status={status} aria-label={t('privacy')}><i /><span role="status">{t(status)}</span></DialogTrigger>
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
