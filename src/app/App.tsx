import { useTranslation } from 'react-i18next'
import { LanguageSelector } from '../components/i18n/LanguageSelector'

export default function App() {
  const { t } = useTranslation()

  return (
    <main className="box-content mx-auto max-w-4xl">
      <h1 className="font-bold">{t('appTitle')}</h1>
      <LanguageSelector />
    </main>
  )
}
