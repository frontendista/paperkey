import { useHotkey } from '@tanstack/react-hotkeys'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input'
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuTrigger } from '@ui-sdk/react/menu'
import { PasswordInput, PasswordInputControl, PasswordInputToggle, type PasswordInputOptions } from '@ui-sdk/react/password-input'
import { useShortcutHint } from '@ui-sdk/react/shortcuts'
import { cn } from 'cn'
import { Archive, Check, Download, Eye, EyeOff, TriangleAlert, Upload } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from '../../../components/ui/ButtonTooltip'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle, dialogWarningIcon, iconButton, menuContent, menuItem } from '../../../components/ui/styles'
import { useShowShortcutHints } from '../../../components/ui/use-show-shortcut-hints'
import { downloadFile } from '../../../lib/download'
import type { BackupError, BackupRequest, BackupResult } from '../backup/backup.worker'
import type { SheetState } from '../types'

const exportShortcut = 'Mod+S'

type Operation =
  | { action: 'export'; state: SheetState; onExport: () => void }
  | { action: 'restore'; onRestore: (state: SheetState) => void }

interface Props {
  ready: boolean
  canExport: boolean
  state: SheetState
  onExport: () => void
  onRestore: (state: SheetState) => void
}

export function BackupMenu({ ready, canExport, state, onExport, onRestore }: Props) {
  const { t } = useTranslation()
  const exportHint = useShortcutHint(exportShortcut)
  const showShortcutHints = useShowShortcutHints()
  const [menuOpen, setMenuOpen] = useState(false)
  const [action, setAction] = useState<Operation['action'] | null>(null)
  const exporting = action === 'export'
  const close = () => setAction(null)
  useHotkey(exportShortcut, event => {
    if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="alertdialog"]')) return
    setMenuOpen(false)
    setAction('export')
  }, { enabled: ready && canExport && action === null, preventDefault: 'always' })
  return <>
    <Menu open={menuOpen} onOpenChange={setMenuOpen}>
      <ButtonTooltip text={showShortcutHints ? t('backupsTooltip', { shortcut: exportHint.text }) : t('backups')}>
        <MenuTrigger aria-label={t('backups')} disabled={!ready} focusableWhenDisabled className={button({ size: 'icon' })}>
          <Archive size={17} aria-hidden="true" />
        </MenuTrigger>
      </ButtonTooltip>
      <MenuContent align="end" sideOffset={6} className={menuContent}>
        <MenuItem value="export" label={t('backupExport')} shortcut={showShortcutHints ? exportShortcut : undefined}
          aria-keyshortcuts={exportHint.ariaKeyshortcuts} disabled={!canExport}
          className={cn(menuItem, '*:data-[slot=menu-shortcut]:ms-auto *:data-[slot=menu-shortcut]:text-xs *:data-[slot=menu-shortcut]:text-muted')}
          onSelect={() => setAction('export')}>
          <MenuItemIcon><Download size={16} /></MenuItemIcon>{t('backupExport')}
        </MenuItem>
        <MenuItem value="import" label={t('backupImport')} className={menuItem} onSelect={() => setAction('restore')}>
          <MenuItemIcon><Upload size={16} /></MenuItemIcon>{t('backupImport')}
        </MenuItem>
      </MenuContent>
    </Menu>
    <Dialog open={action !== null} onOpenChange={open => { if (!open) close() }}>
      <DialogBackdrop className={dialogBackdrop} />
      <DialogContent className={cn(dialogContent, 'max-h-[calc(100dvh_-_2rem)] overflow-y-auto')}>
        <DialogTitle className={dialogTitle}>
          {action === 'restore' && canExport && <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />}
          {t(exporting ? 'backupExport' : 'backupImport')}
        </DialogTitle>
        <DialogDescription className={dialogDescription}>{t(exporting ? 'backupExportHint' : 'backupRestoreHint')}</DialogDescription>
        {action === 'export' && <BackupForm action="export" state={state} onExport={onExport} close={close} />}
        {action === 'restore' && <BackupForm action="restore" onRestore={onRestore} close={close} />}
      </DialogContent>
    </Dialog>
  </>
}

function BackupPasswordInput({ toggleLabel, describedBy, ...props }: PasswordInputOptions & { toggleLabel: string; describedBy?: string }) {
  return <PasswordInput {...props} required className="relative mt-1.5">
    <PasswordInputControl aria-describedby={describedBy}
      className="block w-full rounded-md border border-control-line bg-surface py-2 ps-3 pe-11 text-sm text-ink pointer-coarse:text-[length:max(1rem,16px)]" />
    <PasswordInputToggle aria-label={toggleLabel} className={cn(iconButton, 'absolute inset-y-0 end-1 my-auto')}>
      {({ visible }) => visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
    </PasswordInputToggle>
  </PasswordInput>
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

  return <form className="grid gap-4" onSubmit={submit}>
    {!exporting && <Field className="min-w-0">
      <FieldLabel className="text-sm font-medium">{t('backupFileLabel')}</FieldLabel>
      <FileInput className="mt-1.5" aria-label={t('backupFileLabel')} data-agent-secret accept=".paperkey" value={files}
        disabled={busy} onValueChange={next => { setFiles(next); setError(null) }}
        onReject={() => { setFiles([]); setError('backupInvalid') }} announcement={() => null}>
        <FileInputTrigger className={button({ class: 'w-full' })}>
          {files[0] && <Check size={16} className="shrink-0" aria-hidden="true" />}
          <span className="truncate" title={files[0]?.name} aria-live="polite" data-agent-hidden={files[0] ? true : undefined}>
            {files[0]?.name ?? t('backupFile')}
          </span>
        </FileInputTrigger>
      </FileInput>
    </Field>}
    <Field name="backup-passphrase" data-agent-secret>
      <FieldLabel className="text-sm font-medium">{t('backupPassphrase')}</FieldLabel>
      <BackupPasswordInput toggleLabel={t('backupShowPassphrase')} disabled={busy} autoComplete={exporting ? 'new-password' : 'current-password'}
        value={passphrase} onValueChange={value => { setPassphrase(value); setError(null) }} />
    </Field>
    {exporting && <Field name="backup-confirmation" data-agent-secret invalid={error === 'backupMismatch'}>
      <FieldLabel className="text-sm font-medium">{t('backupConfirmPassphrase')}</FieldLabel>
      <BackupPasswordInput toggleLabel={t('backupShowConfirmation')} disabled={busy} autoComplete="new-password"
        describedBy={error === 'backupMismatch' ? 'backup-error' : undefined}
        value={confirmation} onValueChange={value => { setConfirmation(value); setError(null) }} />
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
