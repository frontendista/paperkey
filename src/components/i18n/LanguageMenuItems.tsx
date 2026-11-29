import { CommandItem } from '@ui-sdk/react/command'
import { useNavigate, useParams } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { languages, resources } from '../../lib/i18n/pages'
import { menuItem } from '../ui/styles'

export function LanguageMenuItems({ onSelect }: { onSelect: () => void }) {
  const navigate = useNavigate()
  const { language } = useParams({ from: '/$language' })

  return languages.map(code => {
    const label = resources[code].translation.languageName
    const current = language === code
    return <CommandItem key={code} value={code} label={label} lang={code} aria-current={current || undefined}
      className={menuItem} onSelect={() => {
        onSelect()
        void navigate({ to: '/$language', params: { language: code }, search: true, hash: true })
      }}>
      {label}{current && <Check size={16} aria-hidden="true" className="ms-auto" />}
    </CommandItem>
  })
}
