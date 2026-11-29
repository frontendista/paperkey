import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import { useNavigate } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { languages, resources } from '../../lib/i18n/pages'
import { button } from '../ui/styles'

const options = languages.map(value => ({ value, label: resources[value].translation.languageName }))

export function LanguageSelector() {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()
  const current = options.find(language => language.value === i18n.resolvedLanguage) ?? options[0]

  return (
    <Select
      items={options}
      value={current.value}
      onValueChange={(language) => {
        if (language) void navigate({ to: '/$language/', params: { language }, search: true, hash: true })
      }}
    >
      <SelectTrigger
        aria-label={t('language')} aria-description={current.label}
        className={button({ size: 'nav', class: 'shrink-0 data-open:bg-subtle max-compact:px-1' })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" sideOffset={6} className="w-max rounded-lg border border-line bg-raised p-1 text-ink shadow-md print:hidden">
        {options.map(({ value, label }) => (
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
