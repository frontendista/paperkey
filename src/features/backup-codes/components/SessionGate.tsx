import { Button } from '@ui-sdk/react/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox'
import { Dialog, DialogBackdrop, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { FileInputTrigger } from '@ui-sdk/react/file-input'
import { Separator } from '@ui-sdk/react/separator'
import { Check, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Brand } from '../../../components/layout/Brand'
import { ConfirmButton } from '../../../components/ui/ConfirmButton'
import { PassphraseInput } from '../../../components/ui/PassphraseInput'
import { button, dialogBackdrop, dialogDescription, dialogTitle, dialogWarningIcon } from '../../../components/ui/styles'
import type { BackupError } from '../backup/backup.worker'
import { useBackupWorker } from '../backup/use-backup-worker'
import type { GateError } from '../session'
import type { SheetState } from '../types'
import { BackupCardDropzone } from './BackupCardDropzone'
import { BackupFileInput } from './BackupFileField'

const screens = {
  create: { title: 'protectTitle', hint: 'protectHint', action: 'protectSheet' },
  migrate: { title: 'protectTitle', hint: 'migrateHint', action: 'protectSheet' },
  unlock: { title: 'unlockTitle', hint: 'unlockHint', action: 'unlockSheet' },
  temporary: { title: 'tabOnly', hint: 'noStorage', action: 'continueInTab' },
  import: { title: 'backupImport', hint: 'initialImportHint', action: 'backupImport' },
  replace: { title: 'backupImport', hint: 'initialReplaceHint', action: 'backupReplace' },
  importTemporary: { title: 'backupImport', hint: 'initialTemporaryHint', action: 'backupImport' },
} as const

interface Props {
  status: 'create' | 'unlock' | 'migrate' | 'temporary'
  needsSheetPassphrase: boolean
  unlock: (passphrase: string, remember: boolean, imported?: SheetState) => Promise<GateError | undefined>
  clear: () => void
}

export function SessionGate({ status, needsSheetPassphrase, unlock, clear }: Props) {
  const { t } = useTranslation()
  const [files, setFiles] = useState<File[]>([])
  const importing = files.length > 0
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState<GateError | BackupError | 'backupMismatch' | 'backupFileTypeError'>()
  const [phase, setPhase] = useState<'idle' | 'reading' | 'saving'>('idle')
  const worker = useBackupWorker()
  const importTrigger = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  const busy = phase !== 'idle'
  const temporary = status === 'temporary'
  const needsPassphrase = importing || needsSheetPassphrase
  const creating = !importing && status !== 'unlock' && needsPassphrase
  const existing = status === 'unlock' || status === 'migrate'
  const showDropError = !importing && error === 'backupFileTypeError'
  const screen = importing ? screens[temporary ? 'importTemporary' : existing ? 'replace' : 'import'] : screens[status]

  function selectBackup(next: File[]) {
    worker.cancel()
    returning.current = next.length === 0
    setPhase('idle')
    setError(undefined)
    setPassword('')
    setConfirmation('')
    setFiles(next)
  }

  async function open(imported?: SheetState) {
    setPhase('saving')
    setError(await unlock(password, remember, imported))
    setPhase('idle')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (creating && password !== confirmation) { setError('backupMismatch'); return }
    if (!importing) { void open(); return }
    if (!password) return
    setError(undefined)
    setPhase('reading')
    worker.run({ action: 'restore', passphrase: password, file: files[0] }, result => {
      if (result.action === 'restore') void open(result.state)
      else {
        setError(result.action === 'error' ? result.error : 'backupFailed')
        setPhase('idle')
      }
    })
  }

  return <Dialog key={importing ? 'import' : 'access'} open dismissible={importing && phase !== 'saving'}
    onOpenChange={next => { if (!next && importing && phase !== 'saving') selectBackup([]) }}>
    <DialogBackdrop className={dialogBackdrop} />
    <BackupFileInput files={files} busy={busy || !crypto.subtle} onChange={next => { if (next.length) selectBackup(next) }}
      onReject={() => setError('backupFileTypeError')}>
      <BackupCardDropzone initialFocus={importing ? 'input[autocomplete="current-password"]' : returning.current ? () => importTrigger.current : undefined}>
        <div className="grid justify-items-center text-center">
          <Brand />
          <DialogTitle className={dialogTitle + ' mt-5 justify-center text-balance max-compact:mt-3'}>
            {importing && existing && <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />}
            {t(screen.title)}
          </DialogTitle>
          <DialogDescription className={dialogDescription + ' text-pretty'}>{t(temporary && creating ? 'temporaryBackupHint' : screen.hint)}</DialogDescription>
        </div>
        <form id="sheet-access" className="grid gap-4" onSubmit={submit}>
          {needsPassphrase && <Field name="sheet-passphrase" data-agent-secret>
            <FieldLabel className="text-sm font-medium">{t('backupPassphrase')}</FieldLabel>
            <PassphraseInput disabled={busy} toggleLabel={t('backupShowPassphrase')}
              autoComplete={creating ? 'new-password' : 'current-password'} value={password}
              onValueChange={next => { setPassword(next); setError(undefined) }} />
          </Field>}
          {creating && <Field name="sheet-confirmation" data-agent-secret invalid={error === 'backupMismatch'}>
            <FieldLabel className="text-sm font-medium">{t('backupConfirmPassphrase')}</FieldLabel>
            <PassphraseInput disabled={busy} toggleLabel={t('backupShowConfirmation')} autoComplete="new-password" value={confirmation}
              describedBy={error === 'backupMismatch' ? 'session-error' : undefined}
              onValueChange={next => { setConfirmation(next); setError(undefined) }} />
          </Field>}
          {!temporary && <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={remember} disabled={busy} onCheckedChange={checked => { setRemember(checked === true); setError(undefined) }}
              className="grid size-[18px] shrink-0 place-items-center rounded border border-control-line bg-surface data-checked:border-ink data-checked:bg-ink data-checked:text-surface">
              <CheckboxIndicator><Check size={14} aria-hidden="true" /></CheckboxIndicator>
            </Checkbox>
            {t('rememberTab')}
          </label>}
          {error && !showDropError && <p id="session-error" role="alert" className="text-sm text-error">{t(error)}</p>}
        </form>
        <div className="mt-4 grid gap-3">
          <Button type="submit" form="sheet-access" disabled={busy || (needsPassphrase && !password) ||
            (creating && !confirmation)}
            data-agent-confirm={importing && existing ? t(screen.hint) : undefined} className={button({ tone: 'dark' })}>
            {t(busy ? importing ? 'backupDecrypting' : 'openingSheet' : screen.action)}
          </Button>
          {importing
            ? <Button disabled={phase === 'saving'} onClick={() => selectBackup([])} className={button()}>{t('cancel')}</Button>
            : <>
              <Separator aria-label={t('or')} className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                {t('or')}
              </Separator>
              <div className="grid gap-1.5 text-center">
                <FileInputTrigger ref={importTrigger} aria-describedby={crypto.subtle ? 'backup-drop-hint' : undefined} className={button({ class: 'w-full' })}>
                  <Upload size={16} aria-hidden="true" />{t('backupImport')}
                </FileInputTrigger>
                {crypto.subtle && <p id="backup-drop-hint" role={showDropError ? 'alert' : undefined}
                  className={showDropError ? 'text-xs text-error' : 'text-xs text-muted'}>
                  {t(showDropError ? 'backupFileTypeError' : 'backupDropHint')}
                </p>}
              </div>
              {existing && <ConfirmButton icon={null} disabled={busy}
                className={button({ tone: 'ghost' })} title={t('deleteSheetTitle')} description={t('clearMessage')}
                confirm={t('deleteSheet')} onConfirm={clear}>{t('deleteSheet')}</ConfirmButton>}
            </>}
        </div>
      </BackupCardDropzone>
    </BackupFileInput>
  </Dialog>
}
