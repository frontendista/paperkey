import { expect, type Page, type Route } from '@playwright/test'
import icons from '../../src/features/backup-codes/catalog/favicons.json' with { type: 'json' }

type Fixture = 'google.com' | 'github.com'

export const iconURL = (host: string) => `https://icon.horse/icon/${host}/32?fallback=404`

export function fixturePng(fixture: Fixture = 'google.com') {
  return Buffer.from(icons[fixture].split(',')[1], 'base64')
}

export function sendIcon(route: Route, fixture: Fixture = 'google.com', status = 200) {
  return route.fulfill({
    status,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
    body: fixturePng(fixture),
  })
}

export async function interceptExternal(page: Page, baseURL: string, respond: (route: Route) => Promise<void> = sendIcon) {
  const origin = new URL(baseURL).origin
  const requests: string[] = []
  await page.route(url => /^https?:$/.test(url.protocol) && url.origin !== origin, async route => {
    const request = route.request()
    requests.push(request.url())
    expect(request.method()).toBe('GET')
    expect(request.postData()).toBeNull()
    if (new URL(request.url()).origin === 'https://icon.horse') await respond(route)
    else await route.abort()
  })
  return requests
}

export async function holdFavicon(page: Page, baseURL: string) {
  const gate = Promise.withResolvers<void>()
  const requests = await interceptExternal(page, baseURL, async route => {
    await gate.promise
    await sendIcon(route)
  })
  return { requests, release: gate.resolve }
}

// Canvas encoding can change the PNG bytes while preserving all the displayed pixels.
export async function expectFixturePixels(page: Page, src: string, fixture: Fixture = 'google.com') {
  const matches = await page.evaluate(async ([stored, original]) => {
    async function pixels(url: string) {
      const image = new Image()
      image.src = url
      await image.decode()
      if (image.naturalWidth !== 32 || image.naturalHeight !== 32) throw new Error('Expected a 32 × 32 icon')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 32
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      return canvas.toDataURL()
    }
    return await pixels(stored) === await pixels(original)
  }, [src, icons[fixture]])
  expect(matches).toBe(true)
}
