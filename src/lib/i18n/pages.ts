import cs from './locales/cs.json' with { type: 'json' }
import en from './locales/en.json' with { type: 'json' }

export const resources = { en: { translation: en }, cs: { translation: cs } }
export const languages = ['en', 'cs'] as const
export type Language = typeof languages[number]
export const siteName = 'Paperkey'
export const siteUrl = 'https://paperkey.frontendista.cz/'

const locales = { en: 'en_GB', cs: 'cs_CZ' }
const images = { en: 'paperkey-preview.png', cs: 'paperkey-preview-cs.png' }

export function languageFromPath(pathname: string) {
  return languages.find(language => [`/${language}`, `/${language}/`, `/${language}.html`, `/${language}/index.html`].includes(pathname))
}

export function pageMetadata(language: Language) {
  const { pageTopic, appDescription, previewImageAlt } = resources[language].translation
  const title = `${siteName} | ${pageTopic}`
  const canonical = `${siteUrl}${language}`
  const image = siteUrl + images[language]
  const tags = {
    'application-name': siteName,
    description: appDescription,
    'og:site_name': siteName,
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
