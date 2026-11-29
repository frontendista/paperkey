import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import { languageFromPath, languages, pageMetadata, resources } from './pages'

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: typeof resources.en
  }
}

i18n.on('languageChanged', (language) => {
  const locale = i18n.resolvedLanguage ?? language
  if (locale !== 'en' && locale !== 'cs') return
  const { title, canonical, tags } = pageMetadata(locale)
  document.documentElement.lang = locale
  document.title = title
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href = canonical
  for (const { attribute, key, content } of tags) {
    document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)!.content = content
  }
})

void i18n.use(LanguageDetector).use(initReactI18next).init({
  resources,
  lng: languageFromPath(location.pathname),
  supportedLngs: [...languages],
  fallbackLng: 'en',
  load: 'languageOnly',
  detection: {
    order: ['localStorage', 'navigator'],
    caches: ['localStorage'],
    lookupLocalStorage: 'backup-code-printer.language',
  },
  interpolation: { escapeValue: false },
})

export default i18n
