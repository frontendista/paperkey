import { Radio, RadioGroup } from '@ui-sdk/react/radio'
import { useTranslation } from 'react-i18next'
import { resources } from './i18n'

export default function App() {
  const { t, i18n } = useTranslation()

  return (
    <main className="box-content mx-auto max-w-4xl">
      <h1 className="font-bold">{t('appTitle')}</h1>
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
    </main>
  )
}
