import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { resources } from '../../lib/i18n'
import { button } from '../ui/styles'

const languages = [
  { value: 'en', label: resources.en.translation.languageName },
  { value: 'cs', label: resources.cs.translation.languageName },
]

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
        className={button({ size: 'nav', class: 'shrink-0 data-open:bg-subtle max-compact:px-1' })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" sideOffset={6} className="w-max rounded-lg border border-line bg-raised p-1 text-ink shadow-md print:hidden">
        {languages.map(({ value, label }) => (
          <SelectItem key={value} value={value} lang={value} label={label}
            className="flex min-h-9 items-center gap-2 rounded px-2 text-sm data-highlighted:bg-subtle">
            {label}
            <SelectItemIndicator className="ms-auto"><Check size={15} aria-hidden="true" /></SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
