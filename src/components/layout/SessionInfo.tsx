import { Button } from '@ui-sdk/react/button'
import { Info, Printer } from 'lucide-react'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from '../ui/ButtonTooltip'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle, toolbarIconButton } from '../ui/styles'

export function SessionInfo({ available, saving, saved, lock }: { lock: () => void; available: boolean; saving: boolean; saved: boolean }) {
  const { t } = useTranslation()
  let status: 'saved' | 'localSession' | 'saving' | 'tabOnly' = saved ? 'saved' : 'localSession'
  if (saving) status = 'saving'
  if (!available) status = 'tabOnly'
  return <Dialog>
    <ButtonTooltip text={t('privacy')}>
      <DialogTrigger className={toolbarIconButton} aria-label={t('privacy')}><Info size={17} aria-hidden="true" /></DialogTrigger>
    </ButtonTooltip>
    <DialogBackdrop className={dialogBackdrop} />
    <DialogContent className={dialogContent}>
      <DialogTitle className={dialogTitle}>{t('privacy')}</DialogTitle>
      <DialogDescription className={dialogDescription}>{t('privateDetails')} {t(available ? 'privacyDetails' : 'noStorage')}</DialogDescription>
      <p role="status" className="mb-4 text-sm text-muted">{t(status)}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {available && <Button disabled={saving} onClick={lock} className={button()}>{t('lockSheet')}</Button>}
        <DialogClose className={button({ tone: 'dark' })}>{t('close')}</DialogClose>
      </div>
    </DialogContent>
  </Dialog>
}

export function Brand() {
  return <h1 className="flex items-center gap-2.5 text-[22px] font-[650] tracking-[-.065em] max-compact:text-[19px]">
    <span className="grid size-[34px] place-items-center rounded-lg border border-line bg-[#171717] text-accent max-compact:size-[29px] max-[20rem]:hidden"><Printer size={23} aria-hidden="true" /></span>
    Paperkey
  </h1>
}
