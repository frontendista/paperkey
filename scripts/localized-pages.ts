import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { languageFromPath, languages, pageMetadata, siteName, siteUrl, type Language } from '../src/lib/i18n/pages.ts'

function escapeHtml(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function renderPage(html: string, language: Language) {
  const { title, canonical, tags } = pageMetadata(language)
  const website = { '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: siteUrl }
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<link rel="canonical" href="${canonical}" />`,
    ...languages.map(code => `<link rel="alternate" hreflang="${code}" href="${siteUrl}${code}" />`),
    `<link rel="alternate" hreflang="x-default" href="${siteUrl}" />`,
    ...tags.map(({ attribute, key, content }) => `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`),
    `<script type="application/ld+json">${JSON.stringify(website)}</script>`,
  ]
  return html.replace('{{language}}', language).replace('<!-- Localized page metadata -->', () => head.join('\n    '))
}

// Match Vercel's clean URL redirects in development and preview.
function redirectLanguagePaths(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, response, next) => {
    const { pathname, search } = new URL(request.url ?? '/', siteUrl)
    const language = languageFromPath(pathname)
    if (!language || pathname === `/${language}`) return next()
    response.writeHead(308, { Location: `/${language}${search}` }).end()
  })
}

export function localizedPages(): Plugin {
  return {
    name: 'localized-pages',
    enforce: 'post',
    configureServer: redirectLanguagePaths,
    configurePreviewServer: redirectLanguagePaths,
    transformIndexHtml(html, { server, originalUrl, path }) {
      if (server) {
        const { pathname } = new URL(originalUrl ?? path, siteUrl)
        return renderPage(html, languageFromPath(pathname) ?? 'en')
      }
    },
    generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset' || typeof index.source !== 'string') this.error('Missing built index.html')
      const template = index.source
      for (const language of languages) {
        const source = renderPage(template, language)
        this.emitFile({ type: 'asset', fileName: `${language}.html`, source })
        if (language === 'en') index.source = source
      }
    },
  }
}
