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
      className="flex items-center gap-0.5 rounded-[7px] border border-line bg-subtle p-0.5"
    >
      {Object.entries(resources).map(([language, { translation }]) => (
        <Radio
          key={language}
          value={language}
          className="rounded-sm px-[9px] py-[3px] font-mono text-xs/[18px] text-muted data-checked:bg-selected data-checked:text-ink data-checked:shadow-[0_1px_3px_#0002] max-compact:px-1.5"
          lang={language}
          aria-label={translation.languageName}
          title={translation.languageName}
        >
          {language.toUpperCase()}
        </Radio>
      ))}
    </RadioGroup>
  )
}
