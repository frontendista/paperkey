'use client'

import { IdCard, Layers, PanelLeft, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { useTranslation } from 'react-i18next'
import { LanguageSelector } from '../components/i18n/LanguageSelector'
import { Brand, SessionInfo } from '../components/layout/SessionInfo'
import { ThemeToggle } from '../components/layout/ThemeToggle'
import { ConfirmButton } from '../components/ui/ConfirmButton'
import { button, countPill } from '../components/ui/styles'
import { AccountEditor } from '../features/backup-codes/components/AccountEditor'
import { AccountList } from '../features/backup-codes/components/AccountList'
import type { BackupError } from '../features/backup-codes/backup/backup.worker'
import { useBackupWorker } from '../features/backup-codes/backup/use-backup-worker'
import { BackupMenu } from '../features/backup-codes/components/BackupMenu'
import { PrintActions } from '../features/backup-codes/components/PrintActions'
import { SheetPanel } from '../features/backup-codes/components/SheetPanel'
import { customFaviconHost } from '../features/backup-codes/custom-favicon'
import { readCodeFile } from '../features/backup-codes/import'
import { SessionGate } from '../features/backup-codes/components/SessionGate'
import { useSheetSession } from '../features/backup-codes/session'
import { addSheetFooters, downloadSheet, paginateAccounts, PrintDocument, SheetPreview } from '../features/backup-codes/output'
import { fontString } from '../features/backup-codes/output/paper'
import { draftFavicon } from '../features/backup-codes/services'
import type { Account, Draft, EntryContent, SheetState } from '../features/backup-codes/types'
import { useFaviconRequests } from '../features/backup-codes/use-favicon-requests'
import { downloadFile } from '../lib/download'
import { siteName } from '../lib/i18n/pages'

const blank: Draft = { service: '', identifier: '', text: '', editingId: null, website: undefined }
const noticeStyle = 'border-b border-line px-panel-x py-2 text-sm text-warning'
const viewOption = 'flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm text-muted aria-checked:bg-selected aria-checked:text-ink aria-checked:shadow-[0_1px_3px_#00000020] max-compact:gap-1 max-compact:text-[13px]'

export default function App() {
  const session = useSheetSession()
  if (session.status !== 'open') return <>
    <div className="flex h-full flex-col rounded-xl border border-line bg-surface">
      <header className="flex min-h-16 items-center border-b border-line px-panel-x"><Brand /></header>
    </div>
    {session.status !== 'loading' && <SessionGate key={session.generation} status={session.status}
      needsSheetPassphrase={session.status !== 'temporary' || (Boolean(crypto.subtle) && !session.canEncrypt)}
      unlock={session.unlock} clear={session.clearSession} />}
  </>
  return <Workspace key={session.generation} session={session} />
}

function Workspace({ session }: { session: ReturnType<typeof useSheetSession> }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'cs' ? 'cs' : 'en'
  const { state, sheetRevision, setState, clearSession, lockSession, storageAvailable, saving } = session
  const { accounts, draft } = state
  const icon = draftFavicon(draft, accounts)
  const faviconRequests = useFaviconRequests(accounts, setState)
  const [editorKey, setEditorKey] = useState(0)
  const [view, setView] = useState('editor')
  const focusEditor = useRef(false)
  useLayoutEffect(() => {
    if (!focusEditor.current) return
    focusEditor.current = false
    document.querySelector<HTMLInputElement>('input[name=service]')?.focus()
  }, [editorKey])
  const [notice, setNotice] = useState<'added' | 'updated' | 'removed' | 'backupRestored' | 'backupExported' | null>(null)
  const [exportError, setExportError] = useState<BackupError | 'exportError' | null>(null)
  const [exportingBackup, setExportingBackup] = useState(false)
  const backupWorker = useBackupWorker()
  const [downloadedRevision, setDownloadedRevision] = useState(-1)
  const [requestedPage, setPage] = useState(0)
  const [fontsReady, setFontsReady] = useState(false)
  const hasAccounts = accounts.length > 0
  useEffect(() => {
    if (!hasAccounts || fontsReady) return
    const typefaces = [fontString('service'), fontString('account'), fontString('code')]
    void Promise.allSettled(typefaces.map(font => document.fonts.load(font))).then(() => setFontsReady(true))
  }, [hasAccounts, fontsReady])
  const [generatedAt, setGeneratedAt] = useState(() => new Date())
  useEffect(() => {
    const untilNextMinute = 60_000 - Date.now() % 60_000
    const timer = window.setTimeout(() => setGeneratedAt(new Date()), untilNextMinute)
    return () => window.clearTimeout(timer)
  }, [generatedAt])
  const valueCount = accounts.filter(account => account.format === 'single').length
  const pageBodies = useMemo(() => paginateAccounts(accounts, language), [accounts, language, fontsReady])
  const pages = useMemo(() => addSheetFooters(pageBodies, language, generatedAt, valueCount > 0), [pageBodies, language, generatedAt, valueCount])
  const pageIndex = Math.min(requestedPage, Math.max(0, pages.length - 1))
  const hasDraft = Boolean(draft.service || draft.identifier || draft.text || draft.value || draft.label || draft.editingId || draft.website)
  const codeCount = accounts.reduce((sum, account) => sum + (account.format === 'single' ? 0 : account.codes.length), 0)
  const hasContent = hasAccounts || hasDraft
  const warnBeforeLeaving = hasAccounts && downloadedRevision !== sheetRevision
  useLayoutEffect(() => {
    if (!warnBeforeLeaving) return
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [warnBeforeLeaving])

  async function downloadCurrentSheet() {
    setExportError(null)
    try {
      await downloadSheet(pages)
      setDownloadedRevision(previous => Math.max(previous, sheetRevision))
    } catch (error) {
      setExportError('exportError')
      throw error
    }
  }

  function downloadBackup() {
    if (exportingBackup) return
    const request = session.prepareExport()
    if (!request) return
    setExportError(null)
    setExportingBackup(true)
    backupWorker.run(request, result => {
      setExportingBackup(false)
      if (result.action !== 'export') {
        setExportError(result.action === 'error' ? result.error : 'backupFailed')
        return
      }
      try {
        downloadFile(result.file, 'paperkey-backup.paperkey')
        setDownloadedRevision(previous => Math.max(previous, sheetRevision))
        setNotice('backupExported')
      } catch { setExportError('backupFailed') }
    })
  }

  function change(patch: Partial<Draft>) {
    setState(current => ({ ...current, draft: { ...current.draft, ...patch } }))
    setNotice(null)
  }
  function resetEditor(focus = false) {
    focusEditor.current = focus
    setEditorKey(value => value + 1)
  }
  function replaceDraft(draft: Draft, focus = false) {
    setState(current => ({ ...current, draft }))
    setNotice(null)
    resetEditor(focus)
  }
  function save(content: EntryContent) {
    const account: Account = {
      id: draft.editingId ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(''),
      service: draft.service.trim(), identifier: draft.identifier.trim(), ...content,
      ...(icon.website && { website: icon.website }),
      ...(icon.cached && { favicon: icon.cached }),
    }
    setState(current => ({
      accounts: current.draft.editingId ? current.accounts.map(item => item.id === account.id ? account : item) : [...current.accounts, account],
      draft: blank,
    }))
    setNotice(draft.editingId ? 'updated' : 'added')
    resetEditor(true)
    if (icon.website && !icon.src) void faviconRequests.load(icon.website)
  }
  function edit(account: Account) {
    setView('editor')
    replaceDraft({
      service: account.service, identifier: account.identifier, editingId: account.id,
      ...(account.format === 'single'
        ? { format: account.format, value: account.value, label: account.label, text: '' }
        : { text: account.codes.join('\n') }),
      website: customFaviconHost(account.service) ? undefined : account.website,
    }, true)
  }
  function remove(id: string) {
    setState(current => ({
      accounts: current.accounts.filter(item => item.id !== id),
      draft: id === current.draft.editingId ? blank : current.draft,
    }))
    if (draft.editingId === id) resetEditor()
    setNotice('removed')
  }
  function reorder(id: string, to: number) {
    setState(current => {
      const from = current.accounts.findIndex(account => account.id === id)
      if (from < 0 || from === to || !current.accounts[to]) return current
      const accounts = [...current.accounts]
      const [moved] = accounts.splice(from, 1)
      accounts.splice(to, 0, moved)
      return { ...current, accounts }
    })
  }
  function restore(restored: SheetState) {
    faviconRequests.cancelAll()
    setState(restored)
    resetEditor()
    setPage(0)
    setExportError(null)
    setView('editor')
    setNotice('backupRestored')
  }

  return <>
    <div className="flex h-full flex-col overflow-clip rounded-xl border border-line bg-surface print:hidden">
      <header className="flex-none border-b border-line bg-surface">
        <div className="grid min-h-16 grid-cols-[1fr_auto_auto] items-center gap-4 px-panel-x max-[40rem]:grid-cols-[1fr_auto] max-[40rem]:gap-2 max-[40rem]:py-[9px] max-[20rem]:gap-x-1 max-[20rem]:px-2">
          <Brand />
          <div className="flex items-center gap-1.5 max-compact:gap-0.5">
            <ThemeToggle />
            <SessionInfo available={storageAvailable} saving={saving} saved={hasContent} lock={lockSession} />
            <LanguageSelector />
          </div>
          <nav className="flex items-center gap-2 border-s border-line ps-4 max-[40rem]:col-span-full max-[40rem]:justify-end max-[40rem]:border-0 max-[40rem]:ps-0" aria-label={t('sheetActions')}>
            <ConfirmButton className={button({ size: 'icon' })} icon={<Trash2 size={17} aria-hidden="true" />}
              label={t('deleteSheet')} tooltip={t('deleteSheet')} disabled={!hasContent} title={t('deleteSheetTitle')} description={t('clearMessage')}
              confirm={t('deleteSheet')} onConfirm={clearSession} />
            <BackupMenu hasContent={hasContent} exporting={exportingBackup} onRestore={restore}
              onExport={hasContent && session.canEncrypt ? downloadBackup : undefined} />
            <PrintActions disabled={!pages.length} onDownload={downloadCurrentSheet} />
          </nav>
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col" aria-label={siteName}>
        {!storageAvailable && <p className={noticeStyle} role="status">{t('noStorage')}</p>}
        {exportError && <p className={noticeStyle} role="alert">{t(exportError)}</p>}
        <SegmentedControl className="flex flex-none gap-[3px] border-b border-line bg-subtle p-[3px] workspace:hidden" aria-label={t('workspace')} value={view} onValueChange={value => { if (value) setView(value) }}>
          <SegmentedControlItem className={viewOption} value="editor"><IdCard size={15} />{t('editorView')}</SegmentedControlItem>
          <SegmentedControlItem className={viewOption} value="preview"><PanelLeft size={15} />{t('previewView')}</SegmentedControlItem>
          <SegmentedControlItem className={viewOption} value="accounts"><Layers size={15} />{t('accountsView')}<span className={countPill} aria-hidden="true">{accounts.length}</span></SegmentedControlItem>
        </SegmentedControl>
        <div className="group/workspace grid min-h-0 flex-1 grid-cols-1 grid-rows-1 workspace:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,.9fr)] workspace:[&>*+*]:border-s workspace:[&>*+*]:border-line" data-view={view}>
          <fieldset className="hidden min-h-0 min-w-0 grid-rows-1 group-data-[view=editor]/workspace:grid workspace:grid">
            <AccountEditor key={editorKey + ':' + (draft.editingId || '')} draft={draft} icon={icon} change={change} save={save}
              cancel={() => replaceDraft(blank)}
              append={text => setState(current => ({...current, draft: {...current.draft, text: [current.draft.text, text].filter(Boolean).join('\n')}}))}
              readFile={readCodeFile} />
          </fieldset>
          <SheetPanel accountCount={accounts.length} codeCount={codeCount} valueCount={valueCount} pageCount={pages.length} pageIndex={pageIndex} setPage={setPage}>
            {pages[pageIndex] && <SheetPreview page={pages[pageIndex]} />}
          </SheetPanel>
          <AccountList accounts={accounts} editingId={draft.editingId} hasDraft={hasDraft} edit={edit} remove={remove} reorder={reorder} />
        </div>
        <p className="sr-only" role="status">{notice && t(notice)}</p>
      </main>
    </div>
    {!accounts.length && <section className="hidden print:block"><h1>{siteName}</h1><p>{t('previewEmpty')}</p></section>}
    <PrintDocument pages={pages} />
  </>
}
