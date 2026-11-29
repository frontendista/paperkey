import { useHotkey } from '@tanstack/react-hotkeys'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu'
import { useShortcutHint } from '@ui-sdk/react/shortcuts'
import { cn } from 'cn'
import { Archive, Download, LockKeyhole, TriangleAlert, Upload } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ButtonTooltip } from '../../../components/ui/ButtonTooltip'
import { PassphraseInput } from '../../../components/ui/PassphraseInput'
import { button, dialogBackdrop, dialogContent, dialogDescription, dialogTitle, dialogWarningIcon, menuContent, menuItem } from '../../../components/ui/styles'
import { useShowShortcutHints } from '../../../components/ui/use-show-shortcut-hints'
import type { BackupError } from '../backup/backup.worker'
import { useBackupWorker } from '../backup/use-backup-worker'
import type { SheetState } from '../types'
import { BackupFileField } from './BackupFileField'

const exportShortcut = 'Mod+S'

interface Props {
  hasContent: boolean
  exporting: boolean
  saving: boolean
  onLock?: () => void
  onExport?: () => void
  onRestore: (state: SheetState) => void
}

export function BackupMenu({ hasContent, exporting, saving, onLock, onExport, onRestore }: Props) {
  const { t } = useTranslation()
  const exportHint = useShortcutHint(exportShortcut)
  const showShortcutHints = useShowShortcutHints()
  const [menuOpen, setMenuOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  useHotkey(exportShortcut, event => {
    if (exporting || event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="alertdialog"]')) return
    setMenuOpen(false)
    onExport?.()
  }, { enabled: Boolean(onExport) && !importOpen, preventDefault: 'always' })
  return <>
    <Menu open={menuOpen} onOpenChange={setMenuOpen}>
      <ButtonTooltip text={showShortcutHints ? t('backupsTooltip', { shortcut: exportHint.text }) : t('backups')}>
        <MenuTrigger aria-label={t('backups')} aria-busy={exporting || undefined} className={button({ size: 'icon' })}>
          <Archive size={17} aria-hidden="true" />
        </MenuTrigger>
      </ButtonTooltip>
      <MenuContent align="end" sideOffset={6} className={menuContent}>
        <MenuItem value="export" label={t('backupExport')} shortcut={showShortcutHints ? exportShortcut : undefined}
          aria-keyshortcuts={exportHint.ariaKeyshortcuts} disabled={!onExport || exporting}
          className={cn(menuItem, '*:data-[slot=menu-shortcut]:ms-auto *:data-[slot=menu-shortcut]:text-xs *:data-[slot=menu-shortcut]:text-muted')}
          onSelect={onExport}>
          <MenuItemIcon><Download size={16} /></MenuItemIcon>{t(exporting ? 'backupEncrypting' : 'backupExport')}
        </MenuItem>
        <MenuItem value="import" label={t('backupImport')} disabled={!crypto.subtle} className={menuItem} onSelect={() => setImportOpen(true)}>
          <MenuItemIcon><Upload size={16} /></MenuItemIcon>{t('backupImport')}
        </MenuItem>
        {onLock && <>
          <MenuSeparator className="my-1 h-px bg-line" />
          <MenuItem value="lock" label={t('lockSheet')} disabled={saving} className={menuItem} onSelect={onLock}>
            <MenuItemIcon><LockKeyhole size={16} /></MenuItemIcon>{t('lockSheet')}
          </MenuItem>
        </>}
      </MenuContent>
    </Menu>
    <Dialog open={importOpen} onOpenChange={setImportOpen}>
      <DialogBackdrop className={dialogBackdrop} />
      <DialogContent className={cn(dialogContent, 'max-h-[calc(100dvh_-_2rem)] overflow-y-auto')}>
        <DialogTitle className={dialogTitle}>
          {hasContent && <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />}
          {t('backupImport')}
        </DialogTitle>
        <DialogDescription className={dialogDescription}>{t('backupRestoreHint')}</DialogDescription>
        {importOpen && <RestoreForm onRestore={state => { onRestore(state); setImportOpen(false) }} />}
      </DialogContent>
    </Dialog>
  </>
}

function RestoreForm({ onRestore }: Pick<Props, 'onRestore'>) {
  const { t } = useTranslation()
  const [passphrase, setPassphrase] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<BackupError | null>(null)
  const [busy, setBusy] = useState(false)
  const worker = useBackupWorker()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !passphrase || !files[0]) return
    setError(null)
    setBusy(true)
    worker.run({ action: 'restore', passphrase, file: files[0] }, result => {
      setBusy(false)
      if (result.action === 'restore') onRestore(result.state)
      else setError(result.action === 'error' ? result.error : 'backupFailed')
    })
  }

  return <form className="grid gap-4" onSubmit={submit}>
    <BackupFileField files={files} busy={busy} onChange={next => { setFiles(next); setError(null) }}
      onReject={() => { setFiles([]); setError('backupInvalid') }} />
    <Field name="backup-passphrase" data-agent-secret>
      <FieldLabel className="text-sm font-medium">{t('backupPassphrase')}</FieldLabel>
      <PassphraseInput toggleLabel={t('backupShowPassphrase')} disabled={busy} autoComplete="current-password"
        value={passphrase} onValueChange={value => { setPassphrase(value); setError(null) }} />
    </Field>
    {error && <p role="alert" className="text-sm text-error">{t(error)}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <DialogClose className={button()}>{t('cancel')}</DialogClose>
      <Button type="submit" disabled={busy || !passphrase || !files.length}
        data-agent-confirm={t('backupRestoreHint')} className={button({ tone: 'dark' })}>
        {t(busy ? 'backupDecrypting' : 'backupReplace')}
      </Button>
    </div>
  </form>
}
