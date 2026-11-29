import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

const site = 'https://paperkey.frontendista.cz'
const variants = {
  en: { title: 'Paperkey | Print your 2FA backup codes', description: /2FA backup codes/, alt: /Print your backup codes/, image: '/paperkey-preview.png', locale: 'en_GB', alternate: 'cs_CZ' },
  cs: { title: 'Paperkey | Tisk záložních kódů pro dvoufázové ověření', description: /záložní kódy/, alt: /Vytiskněte si záložní kódy/, image: '/paperkey-preview-cs.png', locale: 'cs_CZ', alternate: 'en_GB' },
}

for (const language of ['en', 'cs'] as const) {
  test(`redirects old ${language} links to the URL without a trailing slash`, async ({ page, request }) => {
    const query = '?tag=a&tag=b&print'
    const canonical = `/${language}${query}`
    for (const suffix of ['/', '/index.html', '.html']) {
      const redirect = await request.get(`/${language}${suffix}${query}`, { maxRedirects: 0 })
      expect(redirect.status()).toBe(308)
      expect(redirect.headers().location).toBe(canonical)
    }
    await page.goto(`/${language}/${query}#sheet`)
    await expect(page).toHaveURL(canonical + '#sheet')
    await expect(page.locator('html')).toHaveAttribute('lang', language)
  })
}

for (const [path, language] of [['/en', 'en'], ['/cs', 'cs'], ['/', 'en']] as const) {
  test(`serves the ${language} link preview at ${path} without JavaScript`, async ({ page, request }) => {
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    const variant = variants[language]
    const canonical = `${site}/${language}`
    const website = await page.locator('script[type="application/ld+json"]').textContent()
    expect(JSON.parse(website!)).toMatchObject({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Paperkey', url: site + '/' })
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute('content', 'Paperkey')
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Paperkey')
    await expect(page.locator('html')).toHaveAttribute('lang', language)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical)
    for (const [code, href] of [['en', '/en'], ['cs', '/cs'], ['x-default', '/']]) {
      await expect(page.locator(`link[rel="alternate"][hreflang="${code}"]`)).toHaveAttribute('href', site + href)
    }
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical)
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', variant.locale)
    await expect(page.locator('meta[property="og:locale:alternate"]')).toHaveAttribute('content', variant.alternate)
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')

    await expect(page).toHaveTitle(variant.title)
    const description = await page.locator('meta[name="description"]').getAttribute('content')
    expect(description).toContain('Paperkey')
    expect(description).toMatch(variant.description)
    for (const [attribute, prefix] of [['property', 'og'], ['name', 'twitter']]) {
      await expect(page.locator(`meta[${attribute}="${prefix}:title"]`)).toHaveAttribute('content', variant.title)
      await expect(page.locator(`meta[${attribute}="${prefix}:description"]`)).toHaveAttribute('content', description!)
      await expect(page.locator(`meta[${attribute}="${prefix}:image"]`)).toHaveAttribute('content', site + variant.image)
      await expect(page.locator(`meta[${attribute}="${prefix}:image:alt"]`)).toHaveAttribute('content', variant.alt)
    }

    const image = await request.get(variant.image)
    await expect(image).toBeOK()
    expect(image.headers()['content-type']).toBe('image/png')
    const png = await image.body()
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', String(png.readUInt32BE(16)))
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', String(png.readUInt32BE(20)))
  })
}
