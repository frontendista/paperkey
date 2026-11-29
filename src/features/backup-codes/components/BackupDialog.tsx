import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input'
import { PasswordInput, PasswordInputControl } from '@ui-sdk/react/password-input'
import { cn } from 'cn'
import { ArchiveRestore, FileLock2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from '../../../components/ui/ButtonTooltip'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle } from '../../../components/ui/styles'
import { downloadFile } from '../../../lib/download'
import type { BackupError, BackupRequest, BackupResult } from '../backup/backup.worker'
import type { SheetState } from '../types'

type Operation =
  | { action: 'export'; state: SheetState; onExport: () => void }
  | { action: 'restore'; onRestore: (state: SheetState) => void }

export function BackupDialog(props: Operation & { disabled: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const exporting = props.action === 'export'
  const title = t(exporting ? 'backupExport' : 'backupRestore')
  const Icon = exporting ? FileLock2 : ArchiveRestore
  return <Dialog open={open} onOpenChange={setOpen}>
    <ButtonTooltip text={title}>
      <DialogTrigger disabled={props.disabled} focusableWhenDisabled aria-label={title}
        className={button({ size: 'nav', class: 'max-[60rem]:size-toolbar-control max-[60rem]:p-0' })}>
        <Icon size={16} /><span className="max-[60rem]:hidden">{title}</span>
      </DialogTrigger>
    </ButtonTooltip>
    <DialogBackdrop className={dialogBackdrop} />
    <DialogContent className={cn(dialogContent, 'max-h-[calc(100dvh_-_2rem)] overflow-y-auto')}>
      <DialogTitle className={dialogTitle}>{title}</DialogTitle>
      <DialogDescription className={dialogDescription}>{t(exporting ? 'backupExportHint' : 'backupRestoreHint')}</DialogDescription>
      {open && <BackupForm {...props} close={() => setOpen(false)} />}
    </DialogContent>
  </Dialog>
}

function BackupForm(props: Operation & { close: () => void }) {
  const { t } = useTranslation()
  const exporting = props.action === 'export'
  const [passphrase, setPassphrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<BackupError | 'backupMismatch' | null>(null)
  const [busy, setBusy] = useState(false)
  const worker = useRef<Worker | null>(null)
  useLayoutEffect(() => () => {
    worker.current?.terminate()
    worker.current = null
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (worker.current || !passphrase || (!exporting && !files[0])) return
    if (exporting && passphrase !== confirmation) {
      setError('backupMismatch')
      return
    }
    setError(null)
    setBusy(true)
    function finish() {
      worker.current?.terminate()
      worker.current = null
      setBusy(false)
    }
    try {
      const job = new Worker(new URL('../backup/backup.worker.ts', import.meta.url), { type: 'module' })
      worker.current = job
      job.onerror = job.onmessageerror = () => {
        if (worker.current !== job) return
        finish()
        setError('backupFailed')
      }
      job.onmessage = ({ data }: MessageEvent<BackupResult>) => {
        if (worker.current !== job) return
        finish()
        if (data.action === 'error') {
          setError(data.error)
          return
        }
        if (data.action === 'export' && props.action === 'export') {
          try {
            downloadFile(data.file, 'paperkey-backup.paperkey')
          } catch {
            setError('backupFailed')
            return
          }
          props.onExport()
        } else if (data.action === 'restore' && props.action === 'restore') {
          props.onRestore(data.state)
        }
        props.close()
      }
      const request: BackupRequest = props.action === 'export'
        ? { action: 'export', passphrase, state: props.state }
        : { action: 'restore', passphrase, file: files[0] }
      job.postMessage(request)
    } catch {
      finish()
      setError('backupFailed')
    }
  }

  const passwordClass = 'mt-1.5 block w-full rounded-md border border-control-line bg-surface px-3 py-2 text-sm text-ink'
  return <form className="grid gap-4" onSubmit={submit}>
    {!exporting && <FileInput aria-label={t('backupFile')} data-agent-secret accept=".paperkey" value={files}
      disabled={busy} onValueChange={next => { setFiles(next); setError(null) }}
      onReject={() => { setFiles([]); setError('backupInvalid') }} announcement={() => null}>
      <FileInputTrigger className={button({ size: 'small' })}>{t('backupFile')}</FileInputTrigger>
      {files[0] && <p role="status" data-agent-hidden className="mt-1.5 break-all text-sm text-muted">{files[0].name}</p>}
    </FileInput>}
    <Field name="backup-passphrase" data-agent-secret>
      <FieldLabel className="text-sm font-medium">{t('backupPassphrase')}</FieldLabel>
      <PasswordInput required disabled={busy} autoComplete={exporting ? 'new-password' : 'current-password'}
        value={passphrase} onValueChange={value => { setPassphrase(value); setError(null) }}>
        <PasswordInputControl className={passwordClass} />
      </PasswordInput>
    </Field>
    {exporting && <Field name="backup-confirmation" data-agent-secret invalid={error === 'backupMismatch'}>
      <FieldLabel className="text-sm font-medium">{t('backupConfirmPassphrase')}</FieldLabel>
      <PasswordInput required disabled={busy} autoComplete="new-password"
        value={confirmation} onValueChange={value => { setConfirmation(value); setError(null) }}>
        <PasswordInputControl className={passwordClass} aria-describedby={error === 'backupMismatch' ? 'backup-error' : undefined} />
      </PasswordInput>
    </Field>}
    {error && <p id="backup-error" role="alert" className="text-sm text-error">{t(error)}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <DialogClose className={button()}>{t('cancel')}</DialogClose>
      <Button type="submit" disabled={busy || !passphrase || (exporting ? !confirmation : !files.length)}
        data-agent-confirm={exporting ? undefined : t('backupRestoreHint')} className={button({ tone: 'dark' })}>
        {exporting ? t(busy ? 'backupEncrypting' : 'backupDownload') : t(busy ? 'backupDecrypting' : 'backupReplace')}
      </Button>
    </div>
  </form>
}
