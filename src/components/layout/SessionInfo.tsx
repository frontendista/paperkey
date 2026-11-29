import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { Icon } from '../ui/Icon'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle } from '../ui/styles'

export function SessionInfo({ available, saving, saved }: { available: boolean; saving: boolean; saved: boolean }) {
  const { t } = useTranslation()
  let status: 'saved' | 'localSession' | 'saving' | 'tabOnly' = saved ? 'saved' : 'localSession'
  if (saving) status = 'saving'
  if (!available) status = 'tabOnly'
  return <Dialog>
    <DialogTrigger className="flex min-w-[15ch] items-center gap-[7px] font-mono text-xs text-[#46553e] max-toolbar:min-w-0 max-toolbar:text-[11px] max-compact:font-sans" aria-label={t('privacy')}>
      <i aria-hidden="true" className={cn('size-[7px] shrink-0 rounded-full ring-[3px]', saving || !available ? 'bg-[#8b6b32] ring-[#f7f2e7]' : 'bg-[#648e3c] ring-[#f0f6e8]')} />
      <span role="status">{t(status)}</span>
    </DialogTrigger>
    <DialogBackdrop className={dialogBackdrop} />
    <DialogContent className={dialogContent}>
      <DialogTitle className={dialogTitle}>{t('privacy')}</DialogTitle>
      <DialogDescription className={dialogDescription}>{t('privateDetails')} {t('privacyDetails')}</DialogDescription>
      <DialogClose className={button({ tone: 'dark' })}>{t('close')}</DialogClose>
    </DialogContent>
  </Dialog>
}

export function Brand() {
  return <h1 className="flex items-center gap-2.5 text-[22px] font-[650] tracking-[-.065em] max-compact:text-[19px]">
    <span className="grid size-[34px] place-items-center rounded-lg bg-[#222820] text-[#e2f7bd] max-compact:size-[29px]"><Icon name="printer" size={23} /></span>
    Paperkey
  </h1>
}
