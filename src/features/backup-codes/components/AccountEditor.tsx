'use client'

import { Check, ChevronDown, ClipboardList, IdCard, Plus, Upload } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Autocomplete, AutocompleteContent, AutocompleteEmpty, AutocompleteInput,
  AutocompleteItem, AutocompleteItemIcon, AutocompleteTrigger,
} from '@ui-sdk/react/autocomplete'
import { Button } from '@ui-sdk/react/button'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Input } from '@ui-sdk/react/input'
import { Textarea } from '@ui-sdk/react/textarea'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs'
import { FileInput, FileInputDropzone, FileInputTrigger } from '@ui-sdk/react/file-input'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { tv } from 'tailwind-variants/lite'
import { button, panel, panelHeading, panelTitle, scrollArea } from '../../../components/ui/styles'
import { getImportError, importErrorMessages } from '../import/errors'
import { extractCodes } from '../import/text'
import { serviceSuggestions, type draftFavicon } from '../services'
import type { Draft } from '../types'
import { ServiceIcon } from './ServiceIcon'

const label = 'block text-sm/5 font-[550]'
const control = tv({
  base: 'block w-full rounded-md border border-control-line bg-surface px-3 py-2.25 text-ink placeholder:text-placeholder placeholder:opacity-100 aria-invalid:border-error',
  variants: {
    kind: {
      input: 'min-h-9.75 text-sm/normal',
      codes: 'min-h-23.75 resize-y font-mono text-[13px]/[1.65] [font-variant-ligatures:none]',
    },
  },
})
const entryTab = cn(
  'flex items-center gap-1.25 rounded-sm px-2 py-1.25 text-[13px] font-medium text-muted',
  'aria-selected:bg-selected aria-selected:text-ink aria-selected:shadow-[0_1px_3px_#00000020]',
  'min-[20rem]:whitespace-nowrap workspace:max-[64.0625rem]:gap-1 workspace:max-[64.0625rem]:px-1.25',
)
const fieldMessage = 'mt-1.75 text-xs/normal'

function FieldHeading({ children, id, message, invalid, alternatives }: {
  children: ReactNode
  id: string
  message: string
  invalid: boolean
  alternatives?: string[]
}) {
  return <div className="flex items-baseline justify-between gap-2">
    <div className="flex shrink-0 items-baseline gap-2">{children}</div>
    <div className="grid text-end text-xs/normal text-error [&>*]:[grid-area:1/1]">
      {/* Reserve the height of the longest wrapped upload error in this language. */}
      {alternatives?.map(text => <span key={text} aria-hidden="true" data-message={text}
        className="invisible before:content-[attr(data-message)]" />)}
      <span id={id} role={invalid ? 'alert' : undefined} className={invalid ? undefined : 'invisible'}>{message}</span>
    </div>
  </div>
}

interface Props {
  draft: Draft
  icon: ReturnType<typeof draftFavicon>
  change: (patch: Partial<Draft>) => void
  append: (text: string) => void
  save: (codes: string[]) => void
  cancel: () => void
  readFile: (file: File) => Promise<string>
}

export function AccountEditor({ draft, icon, change, append, save, cancel, readFile }: Props) {
  const { t, i18n } = useTranslation()
  const services = serviceSuggestions(i18n.resolvedLanguage)
  const [tab, setTab] = useState('paste')
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState(false)
  const [fileError, setFileError] = useState<{error: unknown} | 'unsupported' | null>(null)
  const readId = useRef(0)
  const serviceInput = useRef<HTMLInputElement>(null)
  const websiteInput = useRef<HTMLInputElement>(null)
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
  const invalidWebsite = icon.showWebsite && Boolean(draft.website?.trim()) && !icon.website
  const websiteError = attempted && invalidWebsite
  const lookupHint = icon.website && !icon.src
    ? <p id="service-icon-hint" className={cn(fieldMessage, 'text-muted')}>{t('faviconLookup')}</p>
    : null
  const noCodes = attempted && codes.length === 0
  const language = i18n.resolvedLanguage === 'cs' ? 'cs' : 'en'
  const uploadMessage = fileError && fileError !== 'unsupported' ? getImportError(fileError.error, language) : t('unsupported')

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

  return <section className={panel} aria-labelledby="editor-title">
    <header className={panelHeading}>
      <IdCard size={18} />
      <h2 id="editor-title" className={panelTitle}>{t(draft.editingId ? 'editTitle' : 'addTitle')}</h2>
    </header>
    <form className={cn(scrollArea, 'flex flex-1 flex-col p-[clamp(14px,1.4vw,22px)]')} autoComplete="off" noValidate onSubmit={event => {
      event.preventDefault()
      if (busy) return
      setAttempted(true)
      if (!draft.service.trim()) { serviceInput.current?.focus(); return }
      if (invalidWebsite) { websiteInput.current?.focus(); return }
      if (!codes.length) {
        reviewCodes()
        return
      }
      save(codes)
    }}>
      <div className="mb-5.25 grid gap-4.25">
        <Field invalid={noService} name="service" data-agent-secret>
          <FieldHeading id="service-error" message={t('serviceRequired')} invalid={noService}>
            <FieldLabel className={label}>{t('service')}</FieldLabel>
          </FieldHeading>
          <Autocomplete name="service" required value={draft.service}
            onValueChange={service => change(service.trim() ? { service } : { service, website: undefined })}
            announcement={event => event.type === 'results' ? t('serviceMatches', { count: event.count }) : null}>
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
            <AutocompleteContent align="start" sideOffset={4} collisionPadding={8}
              className="max-h-[min(15rem,var(--available-height))] w-(--anchor-width) overflow-y-auto overscroll-contain rounded-md border border-line bg-raised p-1 text-ink shadow-md print:hidden">
              <AutocompleteEmpty className="hidden px-2 py-1.5 text-sm text-muted data-empty:block">{t('customServiceHint')}</AutocompleteEmpty>
              {services.map(({ value, keywords, favicon }) => <AutocompleteItem key={value} value={value} keywords={keywords}
                className="flex min-h-8 items-center gap-2 rounded px-2 py-1 text-sm data-highlighted:bg-accent/10">
                <AutocompleteItemIcon><ServiceIcon src={favicon} /></AutocompleteItemIcon>
                {value}
              </AutocompleteItem>)}
            </AutocompleteContent>
          </Autocomplete>
          {!icon.showWebsite && lookupHint}
        </Field>
        <Field name="identifier" data-agent-secret>
          <div className="flex items-center gap-2">
            <FieldLabel className={label}>{t('identifier')}</FieldLabel><span className="text-xs/normal text-muted">{t('optional')}</span>
          </div>
          <Input className={cn(control({ kind: 'input' }), 'mt-1.5')} value={draft.identifier} placeholder={t('identifierExample')} spellCheck={false}
            autoCapitalize="none" onValueChange={identifier => change({identifier})} />
        </Field>
        {icon.showWebsite && <Field name="website" invalid={websiteError} data-agent-secret>
          <FieldHeading id="website-error" message={t('websiteInvalid')} invalid={websiteError}>
            <FieldLabel className={label}>{t('website')}</FieldLabel><span className="text-xs/normal text-muted">{t('optional')}</span>
          </FieldHeading>
          <Input ref={websiteInput} className={cn(control({ kind: 'input' }), 'mt-1.5')} value={draft.website ?? ''}
            placeholder="example.com" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
            aria-invalid={websiteError} aria-describedby={websiteError ? 'website-error' : lookupHint ? 'service-icon-hint' : undefined}
            onValueChange={website => change({ website })} />
          {lookupHint}
        </Field>}
      </div>
      <Tabs className={cn('flex flex-col', tab === 'paste' && 'grow')} value={tab} onValueChange={value => {
        if (!value) return
        readId.current++
        setBusy(false)
        setFileError(null)
        setTab(value)
      }}>
        <FieldHeading id="codes-error" invalid={tab === 'paste' ? noCodes : Boolean(fileError)}
          message={tab === 'paste' ? t('codesRequired') : uploadMessage}
          alternatives={tab === 'upload' ? [t('unsupported'), ...importErrorMessages(language)] : undefined}>
          <div className={label} id="codes-label">{t('codes')}</div>
        </FieldHeading>
        <TabsList className="mt-2 mb-2.5 flex w-fit gap-0.5 rounded-[7px] border border-line bg-subtle p-0.75" aria-label={t('entryMethod')}>
          <TabsTab value="paste" className={entryTab}><ClipboardList size={15} />{t('paste')}</TabsTab>
          <TabsTab value="upload" className={entryTab}><Upload size={15} />{t('upload')}</TabsTab>
        </TabsList>
        <TabsPanel value="paste" className="grid grow grid-rows-[1fr_auto]">
          <Textarea ref={codesInput} name="recovery-codes" data-agent-secret value={draft.text} required aria-labelledby="codes-label"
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
                change({text})
                setImported(true)
              } catch {
                // Keep the original clipboard text when the provider format is unclear.
              }
            }}
            onValueChange={text => change({text})} />
          <p id="codes-hint" className={cn(fieldMessage, 'text-muted')}>{t(imported ? 'reviewHint' : 'codeHint')}</p>
        </TabsPanel>
        <TabsPanel value="upload">
          <FileInput aria-label={t('browse')} data-agent-secret accept={['.pdf', '.txt']} announcement={() => null}
            onValueChange={value => { void importFile(value[0]) }}
            onReject={() => { readId.current++; setBusy(false); setFileError('unsupported') }}>
            <FileInputDropzone className={cn(
              'grid justify-items-center gap-1.25 rounded-[7px] border border-dashed border-control-line bg-subtle p-4.25 text-center',
              'data-dragging:border-accent-strong data-dragging:bg-accent/10',
            )}>
              <Upload size={22} />
              <strong className="text-sm/normal font-[550]">{t(busy ? 'reading' : 'dropTitle')}</strong>
              <span className="text-xs/normal text-muted">{t('fileTypes')}</span>
              <FileInputTrigger aria-describedby={fileError ? 'codes-error' : undefined}
                className={cn(button({ size: 'small' }), 'mt-1.25')}>{t('browse')}</FileInputTrigger>
            </FileInputDropzone>
          </FileInput>
        </TabsPanel>
      </Tabs>
      <div className="mt-4.5 flex items-center gap-2.25">
        <Button type="submit" disabled={busy} className={button({ tone: 'dark' })}>{draft.editingId ? <Check size={16} /> : <Plus size={16} />}{t(draft.editingId ? 'save' : 'add')}</Button>
        {draft.editingId && <Button className={button()} onClick={cancel}>{t('cancel')}</Button>}
      </div>
    </form>
  </section>
}
