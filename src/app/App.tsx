'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { useTranslation } from 'react-i18next'
import { LanguageSelector } from '../components/i18n/LanguageSelector'
import { Brand, SessionInfo } from '../components/layout/SessionInfo'
import { ConfirmButton } from '../components/ui/ConfirmButton'
import { Icon } from '../components/ui/Icon'
import { AccountEditor } from '../features/backup-codes/components/AccountEditor'
import { AccountList } from '../features/backup-codes/components/AccountList'
import { SheetPanel } from '../features/backup-codes/components/SheetPanel'
import { readCodeFile, getImportError } from '../features/backup-codes/import'
import { useSheetSession } from '../features/backup-codes/session'
import { downloadSheet, paginateSheet, PrintDocument, SheetPreview } from '../features/backup-codes/output'
import { fontString } from '../features/backup-codes/output/paper'
import type { Account, Draft } from '../features/backup-codes/types'

const blank: Draft = { service: '', identifier: '', text: '', editingId: null }

export default function App() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'cs' ? 'cs' : 'en'
  const { state: { accounts, draft }, setState, clearSession, ready, storageAvailable, saving } = useSheetSession()
  const [editorKey, setEditorKey] = useState(0)
  const [view, setView] = useState('editor')
  const focusEditor = useRef(false)
  useLayoutEffect(() => {
    if (!focusEditor.current) return
    focusEditor.current = false
    document.querySelector<HTMLInputElement>('input[name=service]')?.focus()
  }, [editorKey])
  const [notice, setNotice] = useState<'added' | 'updated' | 'cleared' | 'removed' | null>(null)
  const [exportError, setExportError] = useState(false)
  const [requestedPage, setPage] = useState(0)
  const [fontsReady, setFontsReady] = useState(false)
  const hasAccounts = accounts.length > 0
  useEffect(() => {
    if (!hasAccounts || fontsReady) return
    const typefaces = [fontString('service'), fontString('account'), fontString('code')]
    void Promise.allSettled(typefaces.map(font => document.fonts.load(font))).then(() => setFontsReady(true))
  }, [hasAccounts, fontsReady])
  const pages = useMemo(() => paginateSheet(accounts, language), [accounts, language, fontsReady])
  const pageIndex = Math.min(requestedPage, Math.max(0, pages.length - 1))
  const hasDraft = Boolean(draft.service || draft.identifier || draft.text || draft.editingId)
  const codeCount = accounts.reduce((sum, account) => sum + account.codes.length, 0)
  const hasContent = hasAccounts || hasDraft

  function change(patch: Partial<Draft>) {
    setState(current => ({ ...current, draft: { ...current.draft, ...patch } }))
    setNotice(null)
  }
  function resetEditor(focus = false) {
    focusEditor.current = focus
    setEditorKey(value => value + 1)
  }
  function save(codes: string[]) {
    const account: Account = {
      id: draft.editingId ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(''),
      service: draft.service.trim(), identifier: draft.identifier.trim(), codes,
    }
    setState(current => ({
      accounts: current.draft.editingId ? current.accounts.map(item => item.id === account.id ? account : item) : [...current.accounts, account],
      draft: blank,
    }))
    setNotice(draft.editingId ? 'updated' : 'added')
    resetEditor(true)
  }
  function edit(account: Account) {
    setView('editor')
    change({ service: account.service, identifier: account.identifier, text: account.codes.join('\n'), editingId: account.id })
    resetEditor(true)
  }
  function remove(id: string) {
    setState(current => ({
      accounts: current.accounts.filter(item => item.id !== id),
      draft: id === current.draft.editingId ? blank : current.draft,
    }))
    if (draft.editingId === id) resetEditor()
    setNotice('removed')
  }
  function clear() {
    clearSession()
    resetEditor()
    setNotice('cleared')
    setPage(0)
    setExportError(false)
    setView('editor')
  }

  return <>
    <div className="screen-workspace">
      <header className="app-header"><div className="frame nav-inner">
        <Brand />
        <div className="nav-settings"><LanguageSelector />
          <SessionInfo available={storageAvailable || !ready} saving={saving} saved={hasContent && ready} />
        </div>
        <nav className="nav-actions" aria-label={t('sheetActions')}>
          <ConfirmButton className="btn clear-btn" disabled={!hasContent} title={t('clearTitle')} description={t('clearMessage')}
            confirm={t('clearConfirm')} onConfirm={clear}><Icon name="trash" size={15} />{t('clear')}</ConfirmButton>
          <Button className="btn" disabled={!accounts.length} onClick={() => window.print()}><Icon name="printer" size={16} />{t('print')}</Button>
          <Button className="btn btn-accent" disabled={!pages.length} pendingAnnouncement={t('downloading')} onClick={async () => {
            setExportError(false)
            try { await downloadSheet(pages) } catch { setExportError(true) }
          }}><Icon name="download" size={16} /><span className="idle-label">{t('download')}</span><span className="pending-label">{t('downloading')}</span></Button>
        </nav>
      </div></header>
      <main className="frame workspace" aria-label={t('appTitle')}>
        {ready && !storageAvailable && <p className="notice" role="status">{t('noStorage')}</p>}
        {exportError && <p className="notice" role="alert">{t('exportError')}</p>}
        <SegmentedControl className="view-switch" aria-label={t('workspace')} value={view} onValueChange={value => { if (value) setView(value) }}>
          <SegmentedControlItem value="editor"><Icon name="account" size={15} />{t('editorView')}</SegmentedControlItem>
          <SegmentedControlItem value="preview"><Icon name="inspect" size={15} />{t('previewView')}</SegmentedControlItem>
          <SegmentedControlItem value="accounts"><Icon name="stack" size={15} />{t('accountsView')}<span className="count-pill" aria-hidden="true">{accounts.length}</span></SegmentedControlItem>
        </SegmentedControl>
        <div className="workspace-grid" data-view={view}>
          <fieldset disabled={!ready} className="editor-pane">
            <AccountEditor key={editorKey + ':' + (draft.editingId || '')} draft={draft} change={change} save={save}
              cancel={() => { change(blank); resetEditor() }}
              append={text => setState(current => ({...current, draft: {...current.draft, text: [current.draft.text, text].filter(Boolean).join('\n')}}))}
              readFile={readCodeFile} describeError={error => getImportError(error, language)} />
          </fieldset>
          <SheetPanel accountCount={accounts.length} codeCount={codeCount} pageCount={pages.length} pageIndex={pageIndex} setPage={setPage}>
            {pages[pageIndex] && <SheetPreview page={pages[pageIndex]} />}
          </SheetPanel>
          <AccountList accounts={accounts} editingId={draft.editingId} hasDraft={hasDraft} edit={edit} remove={remove} />
        </div>
        <p className="sr-only" role="status">{notice && t(notice)}</p>
      </main>
    </div>
    {!accounts.length && <section className="hidden print:block"><h1>{t('appTitle')}</h1><p>{t('previewEmpty')}</p></section>}
    <PrintDocument pages={pages} />
  </>
}
