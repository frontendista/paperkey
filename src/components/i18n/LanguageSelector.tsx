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
      className="language-switch"
    >
      {Object.entries(resources).map(([language, { translation }]) => (
        <Radio
          key={language}
          value={language}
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
