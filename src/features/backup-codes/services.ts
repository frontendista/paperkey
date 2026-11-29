import globalCatalog from './catalog/global.json'
import czechCatalog from './catalog/cs.json'
import britishCatalog from './catalog/en.json'
import icons from './catalog/favicons.json'

interface ServiceEntry {
  name: string
  domain: string
  aliases?: string[]
}

const favicons: Record<string, string> = icons

function suggestions(entries: ServiceEntry[]) {
  return entries.map(({ name, domain, aliases = [] }) => ({
    value: name,
    keywords: [domain, ...aliases],
    favicon: favicons[domain],
  }))
}

const shared = suggestions(globalCatalog)
const czech = suggestions(czechCatalog)
const british = suggestions(britishCatalog)

function forRegion(regional: typeof shared) {
  return [...shared.slice(0, 4), ...regional, ...shared.slice(4)]
}

const catalogs = { cs: forRegion(czech), en: forRegion(british) }

export function serviceSuggestions(language?: string) {
  return language === 'cs' ? catalogs.cs : catalogs.en
}

// Saved accounts keep their icon when the user changes language.
const iconByName = new Map<string, string>()
const services = [...shared, ...czech, ...british]
for (const service of services) {
  for (const keyword of service.keywords) iconByName.set(keyword.toLowerCase(), service.favicon)
}
for (const service of services) iconByName.set(service.value.toLowerCase(), service.favicon)

export function serviceFavicon(name: string) {
  return iconByName.get(name.trim().toLowerCase())
}
