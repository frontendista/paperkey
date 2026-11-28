'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Input } from '@ui-sdk/react/input'
import { Textarea } from '@ui-sdk/react/textarea'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs'
import { FileInput, FileInputDropzone, FileInputTrigger } from '@ui-sdk/react/file-input'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/ui/Icon'
import { extractCodes } from '../import/text'
import type { Draft } from '../types'

interface Props {
  draft: Draft
  change: (patch: Partial<Draft>) => void
  append: (text: string) => void
  save: (codes: string[]) => void
  cancel: () => void
  readFile: (file: File) => Promise<string>
  describeError: (error: unknown) => string
}

export function AccountEditor({ draft, change, append, save, cancel, readFile, describeError }: Props) {
  const { t } = useTranslation()
  const [tab, setTab] = useState('paste')
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState(false)
  const [fileError, setFileError] = useState<{error: unknown} | 'unsupported' | null>(null)
  const readId = useRef(0)
  const serviceInput = useRef<HTMLInputElement>(null)
  const codesInput = useRef<HTMLTextAreaElement>(null)
  const focusCodes = useRef(false)
  useEffect(() => () => { readId.current++ }, [])
  useLayoutEffect(() => {
    if (tab === 'paste' && focusCodes.current) {
      focusCodes.current = false
      codesInput.current?.focus()
    }
  }, [tab])
  const codes = draft.text.split(/\r\n|[\n\r]/).filter(line => line.trim())
  const noService = attempted && !draft.service.trim()
  const noCodes = attempted && codes.length === 0

  function reviewCodes() {
    if (tab === 'paste') codesInput.current?.focus()
    else {
      focusCodes.current = true
      setTab('paste')
    }
  }

  async function importFile(file?: File) {
    if (!file) return
    const id = ++readId.current
    setBusy(true)
    setFileError(null)
    try {
      const text = await readFile(file)
      if (id !== readId.current) return
      append(text)
      setImported(true)
      reviewCodes()
    } catch (error) {
      if (id === readId.current) setFileError({error})
    } finally {
      if (id === readId.current) setBusy(false)
    }
  }

  return <section className="panel" aria-labelledby="editor-title">
    <header className="panel-heading"><Icon name="account" /><h2 id="editor-title">{t(draft.editingId ? 'editTitle' : 'addTitle')}</h2></header>
    <form className="editor" autoComplete="off" noValidate onSubmit={event => {
      event.preventDefault()
      if (busy) return
      setAttempted(true)
      if (!draft.service.trim()) { serviceInput.current?.focus(); return }
      if (!codes.length) {
        reviewCodes()
        return
      }
      save(codes)
    }}>
      <div className="editor-fields">
        <Field invalid={noService} name="service" data-agent-secret>
          <FieldLabel>{t('service')}</FieldLabel>
          <Input ref={serviceInput} required value={draft.service} spellCheck={false}
            placeholder={t('serviceExample')} onValueChange={service => change({service})} aria-describedby={noService ? 'service-error' : undefined} />
          {noService && <p id="service-error" className="error-text" role="alert">{t('serviceRequired')}</p>}
        </Field>
        <Field name="identifier" data-agent-secret>
          <div className="label-line"><FieldLabel>{t('identifier')}</FieldLabel><span>{t('optional')}</span></div>
          <Input value={draft.identifier} placeholder={t('identifierExample')} spellCheck={false}
            autoCapitalize="none" onValueChange={identifier => change({identifier})} />
        </Field>
      </div>
      <Tabs value={tab} onValueChange={value => {
        if (!value) return
        readId.current++
        setBusy(false)
        setFileError(null)
        setTab(value)
      }}>
        <div className="entry-label" id="codes-label">{t('codes')}</div>
        <TabsList className="entry-tabs" aria-label={t('entryMethod')}>
          <TabsTab value="paste"><Icon name="paste" size={15} />{t('paste')}</TabsTab>
          <TabsTab value="upload"><Icon name="upload" size={15} />{t('upload')}</TabsTab>
        </TabsList>
        <TabsPanel value="paste">
          <Textarea ref={codesInput} name="recovery-codes" data-agent-secret value={draft.text} required aria-labelledby="codes-label"
            aria-describedby={noCodes ? 'codes-error' : 'codes-hint'} aria-invalid={noCodes} spellCheck={false} autoCorrect="off"
            autoCapitalize="none" autoComplete="off" className="codes-input" rows={4} placeholder={t('codesPlaceholder')}
            onPaste={event => {
              const input = event.currentTarget
              if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return
              const clipboard = event.clipboardData.getData('text/plain')
              if (!/[\r\n\t]/.test(clipboard) || !clipboard.trim()) return
              try {
                const text = extractCodes(clipboard)
                if (text === clipboard) return
                event.preventDefault()
                change({text})
                setImported(true)
              } catch {
                // Keep the original clipboard text when the provider format is unclear.
              }
            }}
            onValueChange={text => change({text})} />
          {noCodes ? <p role="alert" id="codes-error" className="error-text">{t('codesRequired')}</p>
            : <p id="codes-hint" className="field-hint">{t(imported ? 'reviewHint' : 'codeHint')}</p>}
        </TabsPanel>
        <TabsPanel value="upload">
          <FileInput aria-label={t('browse')} data-agent-secret accept={['.pdf', '.txt']} announcement={() => null}
            onValueChange={value => { void importFile(value[0]) }}
            onReject={() => { readId.current++; setBusy(false); setFileError('unsupported') }}>
            <FileInputDropzone className="dropzone">
              <Icon name="upload" size={22} />
              <strong>{t(busy ? 'reading' : 'dropTitle')}</strong>
              <span>{t('fileTypes')}</span>
              <FileInputTrigger className="btn btn-small">{t('browse')}</FileInputTrigger>
            </FileInputDropzone>
          </FileInput>
          {fileError && <p role="alert" className="error-text">{fileError === 'unsupported' ? t('unsupported') : describeError(fileError.error)}</p>}
        </TabsPanel>
      </Tabs>
      <div className="editor-actions">
        <Button type="submit" disabled={busy} className="btn btn-dark"><Icon name={draft.editingId ? 'check' : 'plus'} size={16} />{t(draft.editingId ? 'save' : 'add')}</Button>
        {draft.editingId && <Button className="btn" onClick={cancel}>{t('cancel')}</Button>}
      </div>
    </form>
  </section>
}
