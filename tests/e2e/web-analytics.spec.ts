import { enterSheet } from './open-sheet'
import { devices, expect, test } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { build, preview, type PreviewServer } from 'vite'
import vercel from '../../vercel.json' with { type: 'json' }

const token = 'phc_paperkey_e2e'
const requests: { path: string, headers: IncomingHttpHeaders, body: Buffer }[] = []
const collector = createServer(async (request, response) => {
  if (request.method === 'POST') {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    requests.push({ path: request.url!, headers: request.headers, body: Buffer.concat(chunks) })
  }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":1}')
})
let directory: string
let server: PreviewServer
let origin: string

test.use({ userAgent: devices['Desktop Chrome'].userAgent })

test.beforeEach(async ({ page }) => {
  requests.length = 0
  // Chromium restores its headless user agent during pagehide. Keep the test visit consistent.
  await page.addInitScript(userAgent => Object.defineProperties(navigator, {
    userAgent: { value: userAgent },
    webdriver: { value: false },
    userAgentData: { value: undefined },
  }), devices['Desktop Chrome'].userAgent)
})

test.beforeAll(async () => {
  await new Promise<void>(resolve => collector.listen(0, '127.0.0.1', resolve))
  const address = collector.address()
  if (!address || typeof address === 'string') throw new Error('Missing collector port')
  directory = await mkdtemp(join(tmpdir(), 'paperkey-analytics-'))
  const config = {
    define: {
      'import.meta.env.VITE_POSTHOG_PROJECT_TOKEN': JSON.stringify(token),
    },
    build: { outDir: join(directory, 'dist') },
    logLevel: 'error' as const,
  }
  await build(config)
  const route = vercel.routes.find(rule => rule.dest === 'https://eu.i.posthog.com/e/')
  if (!route) throw new Error('Missing Vercel EU event route')
  server = await preview({ ...config, preview: {
    host: '127.0.0.1', port: 0,
    proxy: {
      [route.src]: {
        target: `http://127.0.0.1:${address.port}`,
        rewrite: path => path.replace(route.src, new URL(route.dest).pathname),
        configure(proxy) {
          proxy.on('proxyReq', (upstream, incoming) => {
            expect(route.methods).toContain(incoming.method)
            for (const transform of route.transforms) {
              if (transform.type === 'request.headers' && transform.op === 'delete') {
                upstream.removeHeader(transform.target.key)
              }
            }
          })
        },
      },
    },
  } })
  origin = new URL(server.resolvedUrls!.local[0]).origin
})

test.afterAll(async () => {
  await server?.close()
  await new Promise(resolve => collector.close(resolve))
  if (directory) await rm(directory, { recursive: true, force: true })
})

interface TrafficEvent {
  event: string
  properties: Record<string, unknown>
}

function eventsIn({ body, path, headers }: typeof requests[number], marker: string): TrafficEvent[] {
  expect(path).toBe('/e/')
  expect(JSON.stringify([path, headers])).not.toContain(marker)
  expect(headers.cookie).toBeUndefined()
  expect(headers.authorization).toBeUndefined()
  expect(headers.referer).toBeUndefined()
  const json = body[0] === 0x1f ? gunzipSync(body).toString() : body.toString()
  expect(json).not.toContain(marker)
  const payload = JSON.parse(json)
  if (Array.isArray(payload.batch)) {
    expect(payload.api_key).toBe(token)
    return payload.batch
  }
  expect(payload.properties.token).toBe(token)
  return [payload]
}

test('sends only standard page traffic and recognizes a returning browser', async ({ page, context }) => {
  const marker = 'private-analytics-fixture'
  const events = () => requests.flatMap(request => eventsIn(request, marker))
  const pageEvents = () => events().filter(e => e.event !== '$web_vitals')
  const unexpected: string[] = []
  await context.setExtraHTTPHeaders({ authorization: 'Bearer private-test-credential' })
  await context.route(url => url.origin !== origin, async route => {
    unexpected.push(route.request().url())
    await route.abort()
  })

  const firstPost = page.waitForRequest(request => request.method() === 'POST')
  await page.goto(`${origin}/?utm_source=${marker}#${marker}`, { referer: `${origin}/${marker}` })
  await enterSheet(page)
  const browserRequest = await firstPost
  expect(browserRequest.url()).toBe(origin + '/folio')
  expect(await browserRequest.headerValue('cookie')).toContain(`ph_${token}_posthog`)
  await expect(page).toHaveURL(/\/en\?utm_source=/)
  await expect.poll(() => pageEvents().map(e => e.event)).toEqual(['$pageview'])
  const first = pageEvents()[0].properties
  expect(first).toMatchObject({
    token, $pathname: '/en', $current_url: origin + '/en', $referrer: origin,
    $session_entry_url: origin + '/en', $session_entry_referrer: origin,
    $process_person_profile: false, distinct_id: expect.any(String), $session_id: expect.any(String),
  })
  const cookie = (await context.cookies(origin)).find(c => c.name === `ph_${token}_posthog`)
  expect(cookie?.domain).toBe(new URL(origin).hostname)
  expect(decodeURIComponent(cookie!.value)).toContain(first.distinct_id)
  expect(decodeURIComponent(cookie!.value)).not.toContain(marker)
  await page.getByRole('button', { name: 'Privacy', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Privacy' })).not.toContainText('PostHog')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill(marker)
  await page.getByRole('textbox', { name: 'Account identifier' }).fill(marker)
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill(marker)
  await page.evaluate(marker => {
    window.reportError(new Error(marker))
    void Promise.reject(new TypeError(marker))
  }, marker)
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('combobox', { name: 'Language', exact: true }).click()
  await page.getByRole('option', { name: 'Čeština' }).click()
  await expect.poll(() => pageEvents().map(e => e.properties.$pathname)).toEqual(['/en', '/cs'])
  await page.getByRole('button', { name: 'Soukromí', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Soukromí' })).not.toContainText('PostHog')
  page.on('dialog', dialog => dialog.accept())
  await page.reload()
  await expect.poll(() => events().filter(e => e.event === '$pageview')).toHaveLength(3)
  await expect.poll(() => events().filter(e => e.event === '$pageleave')).toHaveLength(1)
  expect(events().every(e => e.properties.distinct_id === first.distinct_id)).toBe(true)
  expect(pageEvents()).toHaveLength(4)
  expect(unexpected).toEqual([])
})

test('sends numeric Web Vitals through the proxy without private page data', async ({ page }) => {
  const marker = 'private-vitals-fixture'
  const posts: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST') posts.push(request.url())
  })
  await page.goto(`${origin}/en?source=${marker}#${marker}`)
  await enterSheet(page)
  await expect.poll(() => requests.flatMap(request => eventsIn(request, marker)).map(e => e.event))
    .toContain('$pageview')
  await page.getByRole('textbox', { name: 'Account identifier' }).fill(marker)
  // Make one interaction long enough for Chromium to report an Event Timing entry.
  await page.evaluate(() => document.addEventListener('click', () => {
    const start = performance.now()
    while (performance.now() - start < 150) { /* simulate a slow handler */ }
  }, { once: true }))
  await page.getByRole('button', { name: 'Privacy', exact: true }).click()
  await page.evaluate(() => new Promise<void>(resolve => {
    const observer = new PerformanceObserver(list => {
      if (list.getEntriesByName('click').length) {
        observer.disconnect()
        requestIdleCallback(() => resolve())
      }
    })
    observer.observe({ type: 'event', buffered: true })
  }))
  await page.goto('about:blank')

  const vitals = () => requests.flatMap(request => eventsIn(request, marker)).filter(e => e.event === '$web_vitals')
  const metricValues = () => Object.assign({}, ...vitals().map(e => e.properties))
  await expect.poll(metricValues).toMatchObject({
    $web_vitals_LCP_value: expect.any(Number), $web_vitals_INP_value: expect.any(Number),
    $web_vitals_CLS_value: expect.any(Number), $web_vitals_FCP_value: expect.any(Number),
  })
  for (const { properties } of vitals()) {
    expect(properties.$current_url).toBe(origin + '/en')
    expect(properties.$pathname).toBe('/en')
    for (const key of Object.keys(properties).filter(key => key.startsWith('$web_vitals_'))) {
      expect(key).toMatch(/^\$web_vitals_(LCP|INP|CLS|FCP)_value$/)
    }
  }
  expect(new Set(posts)).toEqual(new Set([origin + '/folio']))
})

test('prints when all analytics requests fail', async ({ page, context }) => {
  let blocked = 0
  await context.route(url => url.origin === origin && url.pathname === '/folio', async route => {
    blocked++
    await route.abort('blockedbyclient')
  })
  await page.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.printed = 'yes' }
  })
  await page.goto(origin + '/en')
  await enterSheet(page)
  await expect.poll(() => blocked).toBeGreaterThan(0)
  await page.getByRole('combobox', { name: 'Service name', exact: true }).fill('Private account')
  await page.getByRole('textbox', { name: 'Recovery codes' }).fill('example-code')
  await page.getByRole('button', { name: 'Add account', exact: true }).click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes')
})

test('keeps private URLs out of cookies when local storage is unavailable', async ({ page, context }) => {
  const marker = 'private-storage-fixture'
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError') } })
  })
  await page.goto(`${origin}/cs?utm_source=${marker}#${marker}`)
  await expect.poll(() => requests.flatMap(request => eventsIn(request, marker)).map(e => e.event))
    .toContain('$pageview')
  expect((await context.cookies(origin)).some(cookie => cookie.name === `ph_${token}_posthog`)).toBe(false)
})
