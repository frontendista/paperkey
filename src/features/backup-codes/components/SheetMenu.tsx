import { useHotkey } from '@tanstack/react-hotkeys'
import { AlertDialog } from '@ui-sdk/react/alert-dialog'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu'
import { useShortcutHint } from '@ui-sdk/react/shortcuts'
import { cn } from 'cn'
import { ChevronRight, Download, Ellipsis, Languages, LockKeyhole, Moon, Sun, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { Fragment, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SheetCommandPalette, type SheetActionGroup } from './SheetCommandPalette'
import { useDarkTheme } from '../../../components/layout/use-dark-theme'
import { ConfirmDialogContent } from '../../../components/ui/ConfirmButton'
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
  onDelete: () => void
  onLock?: () => void
  onExport?: () => void
  onRestore: (state: SheetState) => void
}

export function SheetMenu({ hasContent, exporting, saving, onDelete, onLock, onExport, onRestore }: Props) {
  const { t } = useTranslation()
  const exportHint = useShortcutHint(exportShortcut)
  const showShortcutHints = useShowShortcutHints()
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<'import' | 'delete' | 'commands' | 'language' | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const paletteOpen = dialog === 'commands' || dialog === 'language'
  const { dark, changeTheme } = useDarkTheme()
  useHotkey(exportShortcut, event => {
    if (exporting || event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="alertdialog"]')) return
    setMenuOpen(false)
    onExport?.()
  }, { enabled: Boolean(onExport) && !dialog, preventDefault: 'always' })
  useHotkey('Mod+K', event => {
    if (paletteOpen) {
      setDialog(null)
      return
    }
    if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="alertdialog"]')) return
    returnFocus.current = !menuOpen && document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement : trigger.current
    setMenuOpen(false)
    setDialog('commands')
  }, { enabled: !dialog || paletteOpen, ignoreInputs: false, preventDefault: 'always' })

  const groups: SheetActionGroup[] = [
    { name: 'backup', items: [
      { value: 'export', label: t(exporting ? 'backupEncrypting' : 'backupExport'), icon: Download,
        disabled: !onExport || exporting, shortcut: exportShortcut, run: onExport },
      { value: 'import', label: t('backupImport'), icon: Upload, disabled: !crypto.subtle, run: () => setDialog('import') },
    ] },
    { name: 'appearance', items: [
      { value: 'theme', label: t(dark ? 'lightTheme' : 'darkTheme'), icon: dark ? Sun : Moon, run: () => changeTheme(!dark) },
      { value: 'language', label: t('language'), icon: Languages, run: () => setDialog('language') },
    ] },
    { name: 'actions', items: [
      ...(onLock ? [{ value: 'lock', label: t('lockSheet'), icon: LockKeyhole, disabled: saving, run: onLock }] : []),
      { value: 'delete', label: t('deleteSheet'), icon: Trash2, disabled: !hasContent, run: () => setDialog('delete') },
    ] },
  ]

  function finalFocus() {
    return returnFocus.current?.isConnected ? returnFocus.current : trigger.current
  }

  return <>
    <Menu open={menuOpen} onOpenChange={open => {
      if (open) returnFocus.current = trigger.current
      setMenuOpen(open)
    }}>
      <ButtonTooltip text={t('moreActions')}>
        <MenuTrigger ref={trigger} aria-label={t('moreActions')} aria-busy={exporting || undefined} className={button({ size: 'icon' })}>
          <Ellipsis size={20} aria-hidden="true" />
        </MenuTrigger>
      </ButtonTooltip>
      <MenuContent align="end" sideOffset={6} collisionPadding={8}
        className={cn(menuContent, 'min-w-52 max-h-(--available-height) overflow-y-auto')}>
        {groups.map(({ name, items }, index) => <Fragment key={name}>
          {index > 0 && <MenuSeparator className="my-1 h-px bg-line" />}
          {items.map(({ value, label, icon: Icon, disabled, shortcut, run }) => <MenuItem key={value} value={value} label={label} disabled={disabled} onSelect={run}
            shortcut={showShortcutHints ? shortcut : undefined} aria-keyshortcuts={shortcut ? exportHint.ariaKeyshortcuts : undefined}
            className={cn(menuItem, value === 'delete' && 'text-danger', '*:data-[slot=menu-shortcut]:ms-auto *:data-[slot=menu-shortcut]:text-xs *:data-[slot=menu-shortcut]:text-muted')}>
            <MenuItemIcon><Icon size={16} /></MenuItemIcon>{label}
            {value === 'language' && <ChevronRight size={14} aria-hidden="true" className="ms-auto text-muted" />}
          </MenuItem>)}
        </Fragment>)}
      </MenuContent>
    </Menu>
    <Dialog open={paletteOpen} onOpenChange={open => { if (!open) setDialog(null) }}>
      <DialogBackdrop className={dialogBackdrop} />
      <DialogContent initialFocus="[data-slot=command-input]" finalFocus={finalFocus}
        className={cn(dialogContent, 'top-[min(20dvh,12rem)] w-[min(460px,calc(100%_-_24px))] translate-y-0 overflow-hidden p-0')}>
        <SheetCommandPalette groups={groups} startInLanguage={dialog === 'language'} onClose={() => setDialog(null)} />
      </DialogContent>
    </Dialog>
    <AlertDialog open={dialog === 'delete'} onOpenChange={open => { if (!open) setDialog(null) }}>
      <ConfirmDialogContent title={t('deleteSheetTitle')} description={t('clearMessage')} confirm={t('deleteSheet')}
        icon={<Trash2 size={17} aria-hidden="true" />} onConfirm={onDelete} finalFocus={finalFocus} />
    </AlertDialog>
    <Dialog open={dialog === 'import'} onOpenChange={open => { if (!open) setDialog(null) }}>
      <DialogBackdrop className={dialogBackdrop} />
      <DialogContent finalFocus={finalFocus} className={cn(dialogContent, 'max-h-[calc(100dvh_-_2rem)] overflow-y-auto')}>
        <DialogTitle className={dialogTitle}>
          {hasContent && <TriangleAlert className={dialogWarningIcon} aria-hidden="true" />}
          {t('backupImport')}
        </DialogTitle>
        <DialogDescription className={dialogDescription}>{t('backupRestoreHint')}</DialogDescription>
        {dialog === 'import' && <RestoreForm onRestore={state => { onRestore(state); setDialog(null) }} />}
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
