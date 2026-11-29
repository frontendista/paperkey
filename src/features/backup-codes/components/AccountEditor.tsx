'use client'

import { Check, ChevronDown, IdCard, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { matchesShortcut } from '@ui-sdk/core/shortcuts'
import { AutocompleteInput, AutocompleteTrigger } from '@ui-sdk/react/autocomplete'
import { Button } from '@ui-sdk/react/button'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Input } from '@ui-sdk/react/input'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { useShortcutHint } from '@ui-sdk/react/shortcuts'
import { Textarea } from '@ui-sdk/react/textarea'
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input'
import { cn } from 'cn'
import { Trans, useTranslation } from 'react-i18next'
import { tv } from 'tailwind-variants/lite'
import { button, panel, panelFooter, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'
import { useShowShortcutHints } from '../../../components/ui/use-show-shortcut-hints'
import { CodeImportError, codeFileAccept, getImportError } from '../import'
import { extractCodes } from '../import/text'
import type { draftFavicon } from '../services'
import { isSingleLine, type Draft, type EntryContent } from '../types'
import { CodeFileDropzone } from './CodeFileDropzone'
import { ServiceIcon } from './ServiceIcon'
import { ServiceSuggestions } from './ServiceSuggestions'

const label = 'block text-sm/5 font-[550]'
const formatOption = 'min-h-8 flex-1 rounded-[5px] px-2 text-sm text-muted data-checked:bg-selected data-checked:font-medium data-checked:text-ink data-checked:shadow-sm'
const control = tv({
  base: 'block w-full rounded-md border border-control-line bg-surface px-3 py-2.25 text-ink pointer-coarse:text-[length:max(1rem,16px)] placeholder:text-placeholder placeholder:opacity-100 aria-invalid:border-error',
  variants: {
    kind: {
      input: 'min-h-9.75 text-sm/normal',
      codes: 'min-h-23.75 resize-y font-mono text-[13px]/[1.65] [font-variant-ligatures:none]',
    },
  },
})
const fieldMessage = 'mt-1.75 text-xs/normal'
const submitShortcut = 'mod+enter'

function submitOnShortcut(event: KeyboardEvent<HTMLFormElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || !matchesShortcut(event.nativeEvent, submitShortcut)) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) event.currentTarget.requestSubmit()
}

function advanceOnEnter(event: KeyboardEvent<HTMLElement>) {
  const field = event.target
  if (event.nativeEvent.isComposing || !matchesShortcut(event.nativeEvent, 'Enter')) return
  const textInput = field instanceof HTMLInputElement && field.type === 'text'
  const formatOption = field instanceof HTMLButtonElement && field.getAttribute('role') === 'radio'
  if ((!textInput && !formatOption) || !field.form) return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return
  const controls = Array.from(field.form.elements)
  const next = controls.slice(controls.indexOf(field) + 1).find((control): control is HTMLElement =>
    control instanceof HTMLElement && control.tabIndex >= 0 && !control.matches(':disabled') && control.checkVisibility())
  next?.focus()
}

function FieldHeading({ children, id, message, invalid, hint }: {
  children: ReactNode
  id: string
  message?: string
  invalid?: boolean
  hint?: string
}) {
  return <div className="flex items-baseline justify-between gap-2">
    <div className="flex shrink-0 items-baseline gap-2">{children}</div>
    <div id={id} className="grid min-w-0 text-end text-xs/normal [&>span]:[grid-area:1/1]">
      {message && <span role={invalid ? 'alert' : undefined}
        className={cn('text-error', !invalid && 'invisible')}>{message}</span>}
      {hint && !invalid && <span className="text-muted">{hint}</span>}
    </div>
  </div>
}

interface Props {
  draft: Draft
  icon: ReturnType<typeof draftFavicon>
  change: (patch: Partial<Draft>) => void
  append: (text: string) => void
  save: (content: EntryContent) => void
  cancel: () => void
  readFile: (file: File) => Promise<string>
}

export function AccountEditor({ draft, icon, change, append, save, cancel, readFile }: Props) {
  const { t, i18n } = useTranslation()
  const shortcutHint = useShortcutHint(submitShortcut)
  const showShortcutHints = useShowShortcutHints()
  const [attempted, setAttempted] = useState(false)
  const [multilinePaste, setMultilinePaste] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState(false)
  const [fileError, setFileError] = useState<{error: unknown} | null>(null)
  const readId = useRef(0)
  const serviceInput = useRef<HTMLInputElement>(null)
  const websiteInput = useRef<HTMLInputElement>(null)
  const codesInput = useRef<HTMLTextAreaElement>(null)
  const valueInput = useRef<HTMLInputElement>(null)
  useEffect(() => () => { readId.current++ }, [])
  const codes = draft.text.split(/\r\n|[\n\r]/).filter(line => line.trim())
  const single = draft.format === 'single'
  const value = draft.value ?? ''
  const invalidValue = multilinePaste || (attempted && !value.trim())
  const noService = attempted && !draft.service.trim()
  const invalidWebsite = icon.showWebsite && Boolean(draft.website?.trim()) && !icon.website
  const websiteError = attempted && invalidWebsite
  const lookupHint = icon.website && !icon.src
    ? <p id="service-icon-hint" className={cn(fieldMessage, 'text-muted')}>{t('faviconLookup')}</p>
    : null
  const noCodes = attempted && codes.length === 0
  const language = i18n.resolvedLanguage === 'cs' ? 'cs' : 'en'
  const feedback = fileError ? getImportError(fileError.error, language)
    : busy ? t('reading') : imported && codes.length ? t('reviewHint') : null
  const picker = <FileInputTrigger aria-describedby={fileError ? 'codes-feedback' : undefined}
    className="rounded-xs font-medium text-ink underline decoration-current underline-offset-2 pointer-fine:enabled:hover:text-accent-strong disabled:text-muted" />

  async function importFiles(files: File[]) {
    if (!files.length) return
    const id = ++readId.current
    setBusy(true)
    setFileError(null)
    try {
      const parts: string[] = []
      for (const file of files) {
        parts.push(await readFile(file))
        if (id !== readId.current) return
      }
      append(parts.join('\n'))
      setImported(true)
      codesInput.current?.focus()
    } catch (error) {
      if (id === readId.current) setFileError({error})
    } finally {
      if (id === readId.current) setBusy(false)
    }
  }

  return <section className={panel} aria-labelledby="editor-title">
    <header className={panelHeading}>
      <IdCard size={18} />
      <h2 id="editor-title" className={panelTitle}>{t(draft.editingId ? 'editTitle' : 'addTitle')}</h2>
    </header>
    <form className={cn(scrollArea, 'flex flex-1 flex-col p-[clamp(14px,1.4vw,22px)]')} autoComplete="off" noValidate
      onKeyDownCapture={submitOnShortcut} onKeyDown={advanceOnEnter} onSubmit={event => {
      event.preventDefault()
      if (busy) return
      setAttempted(true)
      if (!draft.service.trim()) { serviceInput.current?.focus(); return }
      if (invalidWebsite) { websiteInput.current?.focus(); return }
      if (single) {
        if (!value.trim()) { valueInput.current?.focus(); return }
        const label = draft.label?.trim()
        save({ format: 'single', value, ...(label && { label }) })
      } else {
        if (!codes.length) { codesInput.current?.focus(); return }
        save({ codes })
      }
    }}>
      <div className="mb-5.25 grid gap-4.25">
        <Field invalid={noService} name="service" data-agent-secret>
          <FieldHeading id="service-error" message={t('serviceRequired')} invalid={noService}>
            <FieldLabel className={label}>{t('service')}</FieldLabel>
          </FieldHeading>
          <ServiceSuggestions value={draft.service}
            onValueChange={service => change(service.trim() ? { service } : { service, website: undefined })}>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center">
                <ServiceIcon src={icon.src} />
              </span>
              <AutocompleteInput className={cn(control({ kind: 'input' }), 'ps-10 pe-10')} ref={serviceInput}
                data-agent-secret autoComplete="off" spellCheck={false} placeholder={t('serviceExample')}
                aria-invalid={noService} aria-describedby={noService ? 'service-error' : lookupHint && !icon.showWebsite ? 'service-icon-hint' : undefined} />
              <AutocompleteTrigger aria-label={t('showServices')}
                className="absolute inset-y-px end-px grid w-9 place-items-center rounded-e-md text-muted pointer-fine:enabled:hover:bg-ink/5">
                <ChevronDown size={15} aria-hidden="true" />
              </AutocompleteTrigger>
            </div>
          </ServiceSuggestions>
          {!icon.showWebsite && lookupHint}
        </Field>
        <Field name="identifier" data-agent-secret>
          <FieldHeading id="identifier-hint" hint={t('optional')}>
            <FieldLabel className={label}>{t('identifier')}</FieldLabel>
          </FieldHeading>
          <Input className={cn(control({ kind: 'input' }), 'mt-1.5')} value={draft.identifier} placeholder={t('identifierExample')} spellCheck={false}
            aria-describedby="identifier-hint" autoCapitalize="none" onValueChange={identifier => change({identifier})} />
        </Field>
        {icon.showWebsite && <Field name="website" invalid={websiteError} data-agent-secret>
          <FieldHeading id="website-message" message={t('websiteInvalid')} invalid={websiteError} hint={t('optional')}>
            <FieldLabel className={label}>{t('website')}</FieldLabel>
          </FieldHeading>
          <Input ref={websiteInput} className={cn(control({ kind: 'input' }), 'mt-1.5')} value={draft.website ?? ''}
            placeholder="example.com" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
            aria-invalid={websiteError} aria-describedby={lookupHint ? 'website-message service-icon-hint' : 'website-message'}
            onValueChange={website => change({ website })} />
          {lookupHint}
        </Field>}
      </div>
      <SegmentedControl className="mb-3 flex shrink-0 gap-1 rounded-md border border-control-line bg-subtle p-0.5"
        aria-label={t('entryFormat')} value={draft.format ?? 'codes'} disabled={busy}
        onKeyDownCapture={advanceOnEnter}
        onValueChange={format => {
          if (format === 'codes' || format === 'single') {
            change({ format })
            setAttempted(false)
            setMultilinePaste(false)
          }
        }}>
        <SegmentedControlItem className={formatOption} value="codes">{t('backupCodes')}</SegmentedControlItem>
        <SegmentedControlItem className={formatOption} value="single">{t('singleValue')}</SegmentedControlItem>
      </SegmentedControl>
      {single ? <div className="grid content-start gap-4">
        <Field name="value-label" data-agent-secret>
          <FieldHeading id="value-label-hint" hint={t('optional')}>
            <FieldLabel className={label}>{t('valueLabel')}</FieldLabel>
          </FieldHeading>
          <Input className={cn(control({ kind: 'input' }), 'mt-1.5')} value={draft.label ?? ''} placeholder={t('valueLabelExample')}
            aria-describedby="value-label-hint" onValueChange={(label, details) => {
              if (isSingleLine(label)) change({ label })
              else details.cancel()
            }} />
        </Field>
        <Field name="single-value" invalid={invalidValue} data-agent-secret>
          <FieldHeading id="value-error" message={t(multilinePaste ? 'oneLineRequired' : 'valueRequired')} invalid={invalidValue}>
            <FieldLabel className={label}>{t('value')}</FieldLabel>
          </FieldHeading>
          <Input ref={valueInput} className={cn(control({ kind: 'input' }), 'mt-1.5 font-mono [font-variant-ligatures:none]')}
            required value={value} placeholder="ABCD-1234-EFGH-5678" spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off"
            aria-invalid={invalidValue} aria-describedby={invalidValue ? 'value-error' : undefined}
            onPaste={event => {
              if (isSingleLine(event.clipboardData.getData('text/plain'))) return
              event.preventDefault()
              setMultilinePaste(true)
            }} onValueChange={(value, details) => {
              if (!isSingleLine(value)) { details.cancel(); return }
              setMultilinePaste(false)
              change({ value })
            }} />
        </Field>
      </div> : <FileInput className="flex grow flex-col" aria-label={t('browse')} data-agent-secret
        multiple value={[]} accept={codeFileAccept} disabled={busy}
        announcement={() => null} onValueChange={(files, details) => {
          if (!details.rejected.length) void importFiles(files)
        }} onReject={() => setFileError({error: new CodeImportError('unsupported')})}>
        <FieldHeading id="codes-error" invalid={noCodes} message={t('codesRequired')}>
          <label className={label} id="codes-label" htmlFor="recovery-codes">{t('codes')}</label>
        </FieldHeading>
        <CodeFileDropzone>
          <Textarea id="recovery-codes" ref={codesInput} name="recovery-codes" data-agent-secret value={draft.text} required aria-labelledby="codes-label"
            aria-describedby={noCodes ? 'codes-error' : 'codes-hint'} aria-invalid={noCodes} spellCheck={false} autoCorrect="off"
            autoCapitalize="none" autoComplete="off" className={control({ kind: 'codes' })} rows={4} placeholder={t('codesPlaceholder')}
            onPaste={event => {
              const input = event.currentTarget
              if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return
              const clipboard = event.clipboardData.getData('text/plain')
              if (!/[\r\n\t]/.test(clipboard) || !clipboard.trim()) return
              try {
                const text = extractCodes(clipboard)
                if (text === clipboard) return
                event.preventDefault()
                setFileError(null)
                change({text})
                setImported(true)
              } catch {
                // Keep the original clipboard text when the provider format is unclear.
              }
            }}
            onValueChange={text => { setFileError(null); change({text}) }} />
        </CodeFileDropzone>
        <p id="codes-hint" className="mt-2 text-xs/normal text-muted">
          {feedback && <><span id="codes-feedback" role={fileError ? 'alert' : 'status'}
            className={fileError ? 'text-error' : undefined}>{feedback}</span>{' '}</>}
          {!busy && <Trans i18nKey={feedback ? 'chooseAnotherFile' : 'codeHint'} components={{ pick: picker }} />}
        </p>
      </FileInput>}
      <div className="mt-4.5 flex items-center gap-2.25">
        <Button type="submit" disabled={busy} aria-keyshortcuts={shortcutHint.ariaKeyshortcuts}
          className={button({ tone: 'dark', class: 'flex-1 flex-wrap' })}>
          <span className="inline-flex items-center gap-2">
            {draft.editingId ? <Check size={16} /> : <Plus size={16} />}{t(draft.editingId ? 'save' : 'add')}
          </span>
          {showShortcutHints && <kbd aria-hidden="true" className="rounded border border-current/30 px-1 font-sans text-[11px] font-normal">
            {shortcutHint.text}
          </kbd>}
        </Button>
        {draft.editingId && <Button className={button()} onClick={cancel}>{t('cancel')}</Button>}
      </div>
    </form>
    <footer className={panelFooter}>
      <a href="https://frontendista.cz" target="_blank" rel="noreferrer"
        className="rounded-xs underline underline-offset-2 pointer-fine:hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong">
        frontendista.cz
      </a>
    </footer>
  </section>
}
