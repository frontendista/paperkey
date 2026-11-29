import globalCatalog from './catalog/global.json'
import czechCatalog from './catalog/cs.json'
import britishCatalog from './catalog/en.json'
import icons from './catalog/favicons.json'
import { customFaviconHost, isCustomFavicon } from './custom-favicon'
import type { Account, Draft } from './types'

interface ServiceEntry {
  name: string
  domain: string
  aliases?: string[]
}

const favicons: Record<string, string> = icons

function suggestions(entries: ServiceEntry[]) {
  return entries.map(({ name, domain, aliases = [] }) => ({
    value: name,
    label: name,
    domain,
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

function websiteIcon(host?: string) {
  return host ? iconByName.get(host) ?? iconByName.get(host.replace(/^www\./, '')) : undefined
}

export function accountFavicon(account: Account) {
  const local = iconByName.get(account.service.trim().toLowerCase()) ?? websiteIcon(account.website ?? customFaviconHost(account.service))
  return local ?? (isCustomFavicon(account.favicon) ? account.favicon : undefined)
}

export function draftFavicon(draft: Draft, accounts: Account[]) {
  const name = draft.service.trim().toLowerCase()
  const host = customFaviconHost(name)
  const catalog = iconByName.get(name) ?? websiteIcon(host)
  const showWebsite = Boolean(name && !host && !catalog)
  const website = catalog ? undefined : host ?? (showWebsite ? customFaviconHost(draft.website ?? '') : undefined)
  const local = catalog ?? websiteIcon(website)
  const cached = website && !local
    ? accounts.find(account => account.website === website && isCustomFavicon(account.favicon))?.favicon
    : undefined
  return { website, showWebsite, cached, src: local ?? cached }
}
