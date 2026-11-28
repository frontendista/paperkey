import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import cs from './locales/cs.json'
import en from './locales/en.json'

export const resources = {
  en: { translation: en },
  cs: { translation: cs },
}

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: typeof resources.en
  }
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = i18n.resolvedLanguage ?? language
  document.title = i18n.t('appTitle')
})

void i18n.use(LanguageDetector).use(initReactI18next).init({
  resources,
  supportedLngs: Object.keys(resources),
  fallbackLng: 'en',
  load: 'languageOnly',
  detection: {
    order: ['localStorage', 'navigator'],
    caches: ['localStorage'],
    lookupLocalStorage: 'backup-code-printer.language',
  },
  interpolation: { escapeValue: false },
})
