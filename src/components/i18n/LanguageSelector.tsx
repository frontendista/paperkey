import { Radio, RadioGroup } from '@ui-sdk/react/radio'
import { useTranslation } from 'react-i18next'
import { resources } from '../../lib/i18n'

export function LanguageSelector() {
  const { t, i18n } = useTranslation()

  return (
    <RadioGroup
      aria-label={t('language')}
      value={i18n.resolvedLanguage}
      onValueChange={(language) => {
        if (language) void i18n.changeLanguage(language)
      }}
      className="mt-6 flex gap-2 print:hidden"
    >
      {Object.entries(resources).map(([language, { translation }]) => (
        <Radio
          key={language}
          value={language}
          lang={language}
          className="cursor-pointer rounded border px-3 py-1 data-checked:bg-slate-800 data-checked:text-white"
        >
          {translation.languageName}
        </Radio>
      ))}
    </RadioGroup>
  )
}
