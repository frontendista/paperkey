import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import { Check, ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { resources } from '../../lib/i18n'
import czechFlag from './flags/cz.svg'
import ukFlag from './flags/gb.svg'

const languages = [
  { value: 'en', label: resources.en.translation.languageName, flag: ukFlag },
  { value: 'cs', label: resources.cs.translation.languageName, flag: czechFlag },
]

function LanguageFlag({ src }: { src: string }) {
  return <span className="grid w-[2em] shrink-0 place-items-center">
    <img src={src} alt="" className="h-[1em] w-auto rounded-[2px] ring-1 ring-ink/15" />
  </span>
}

export function LanguageSelector() {
  const { t, i18n } = useTranslation()
  const current = languages.find(language => language.value === i18n.resolvedLanguage) ?? languages[0]

  return (
    <Select
      items={languages}
      value={current.value}
      onValueChange={(language) => {
        if (language) void i18n.changeLanguage(language)
      }}
    >
      <SelectTrigger
        aria-label={t('language')} aria-description={current.label}
        className="inline-flex h-toolbar-control shrink-0 items-center gap-1.5 rounded-md border border-control-line bg-surface px-2 font-mono text-xs font-medium text-ink data-open:bg-subtle max-compact:gap-1 max-compact:px-1"
      >
        <LanguageFlag src={current.flag} />
        <SelectValue>{current.value.toUpperCase()}</SelectValue>
        <ChevronDown size={12} className="text-muted" aria-hidden="true" />
      </SelectTrigger>
      <SelectContent align="end" sideOffset={6} className="min-w-36 rounded-lg border border-line bg-raised p-1 text-ink shadow-md print:hidden">
        {languages.map(({ value, label, flag }) => (
          <SelectItem key={value} value={value} lang={value} label={label}
            className="flex min-h-9 items-center gap-2 rounded px-2 text-sm data-highlighted:bg-subtle">
            <LanguageFlag src={flag} />
            {label}
            <SelectItemIndicator className="ms-auto"><Check size={15} aria-hidden="true" /></SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
