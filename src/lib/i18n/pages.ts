import cs from './locales/cs.json' with { type: 'json' }
import en from './locales/en.json' with { type: 'json' }

export const resources = { en: { translation: en }, cs: { translation: cs } }
export const languages = ['en', 'cs'] as const
export type Language = typeof languages[number]
export const siteUrl = 'https://backup-code-printer.vercel.app/'

const locales = { en: 'en_GB', cs: 'cs_CZ' }
const images = { en: 'paperkey-preview.png', cs: 'paperkey-preview-cs.png' }

export function languageFromPath(pathname: string) {
  return languages.find(language => [`/${language}`, `/${language}/`, `/${language}.html`, `/${language}/index.html`].includes(pathname))
}

export function pageMetadata(language: Language) {
  const { appTitle, appDescription, previewImageAlt } = resources[language].translation
  const title = `${appTitle} | Paperkey`
  const canonical = `${siteUrl}${language}`
  const image = siteUrl + images[language]
  const tags = {
    description: appDescription,
    'og:title': title,
    'og:description': appDescription,
    'og:url': canonical,
    'og:locale': locales[language],
    'og:locale:alternate': locales[language === 'en' ? 'cs' : 'en'],
    'og:image': image,
    'og:image:alt': previewImageAlt,
    'twitter:title': title,
    'twitter:description': appDescription,
    'twitter:image': image,
    'twitter:image:alt': previewImageAlt,
  }
  return {
    title, canonical,
    tags: Object.entries(tags).map(([key, content]) => ({
      attribute: key.startsWith('og:') ? 'property' : 'name', key, content,
    })),
  }
}
