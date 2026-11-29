'use client'

import { Button } from '@ui-sdk/react/button'
import { createDialogController, Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { cn } from 'cn'
import { Download, Trash2, TriangleAlert } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle, dialogWarningIcon } from '../../../components/ui/styles'

interface Props {
  guarded: boolean
  onDownload: () => Promise<void>
  onClear: () => void
}

export function LeaveSheetGuard({ guarded, onDownload, onClear }: Props) {
  const { t } = useTranslation()
  const [dialog] = useState(() => createDialogController())
  useLayoutEffect(() => {
    if (!guarded) return
    let timer: number | undefined
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
      // Browsers give no callback for Stay. The timer can open the dialog when the page resumes.
      window.clearTimeout(timer)
      timer = window.setTimeout(() => dialog.setOpen(true), 0)
    }
    function closeDialog() {
      window.clearTimeout(timer)
      dialog.close()
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('pagehide', closeDialog)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('pagehide', closeDialog)
      closeDialog()
    }
  }, [dialog, guarded])

  return <Dialog controller={dialog}>
    <DialogBackdrop className={dialogBackdrop} />
    <DialogContent className={cn(dialogContent, 'max-h-[calc(100dvh_-_2rem)] overflow-y-auto')}>
      <DialogTitle className={dialogTitle}>
        <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />{t('leaveTitle')}
      </DialogTitle>
      <DialogDescription className={dialogDescription}>{t('leaveMessage')}</DialogDescription>
      <div className="grid gap-2">
        <DialogClose className={button()}>{t('keepEditing')}</DialogClose>
        <Button className={button({ tone: 'accent' })} pendingAnnouncement={t('downloading')} onClick={onDownload}
          render={(props, { pending, error }) => <>
            <button {...props}><Download size={16} />{t(pending ? 'downloading' : 'download')}</button>
            {Boolean(error) && <p className="text-sm text-error" role="alert">{t('exportError')}</p>}
          </>} />
        <ConfirmButton className={button({ tone: 'ghost' })} icon={<Trash2 size={15} aria-hidden="true" />} title={t('deleteSheetTitle')} description={t('clearMessage')}
          confirm={t('deleteSheet')} onConfirm={onClear}>
          {t('deleteSheet')}
        </ConfirmButton>
      </div>
    </DialogContent>
  </Dialog>
}
