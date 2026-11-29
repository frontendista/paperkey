import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router'
import i18n from '../lib/i18n'
import { languages } from '../lib/i18n/pages'
import App from './App'

const root = createRootRoute()

const languagePage = createRoute({
  getParentRoute: () => root,
  path: '$language',
  params: {
    parse: ({ language }) => {
      const supported = languages.find(code => code === language)
      return supported ? { language: supported } : false
    },
  },
  beforeLoad: async ({ params }) => {
    if (i18n.resolvedLanguage !== params.language) await i18n.changeLanguage(params.language)
  },
  component: App,
})

const fallback = createRoute({
  getParentRoute: () => root,
  path: '$',
  beforeLoad: () => {
    throw redirect({
      to: '/$language/',
      params: { language: i18n.resolvedLanguage === 'cs' ? 'cs' : 'en' },
      search: true, hash: true, replace: true,
    })
  },
})

export const router = createRouter({
  routeTree: root.addChildren([languagePage, fallback]),
  trailingSlash: 'always',
  // Language changes must preserve incoming query strings, including repeated keys and bare flags.
  parseSearch: raw => ({ raw }),
  stringifySearch: ({ raw }) => raw ?? '',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
