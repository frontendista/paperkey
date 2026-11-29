import type { CaptureResult } from 'posthog-js/dist/module.slim.no-external'
import { languageFromPath, siteUrl } from './i18n/pages'

const liveSite = location.origin === new URL(siteUrl).origin
const token = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN ??
  (liveSite ? import.meta.env.VITE_POSTHOG_LIVE_PROJECT_TOKEN : undefined)
const proxyPath = import.meta.env.VITE_POSTHOG_PROXY_PATH
export const webAnalyticsEnabled = Boolean(import.meta.env.PROD && token && proxyPath?.startsWith('/'))

const trafficProperties = new Set([
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$process_person_profile',
  '$pageview_id', '$prev_pageview_id', '$prev_pageview_duration', '$lib', '$lib_version',
  '$browser', '$browser_version', '$os', '$os_version', '$device_type', '$screen_width', '$screen_height',
])

function httpReferrer(value: unknown) {
  if (typeof value !== 'string' || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol === 'https:' || url.protocol === 'http:') return url
}

function trafficEvent({ event, uuid, timestamp, properties }: CaptureResult): CaptureResult | null {
  if (event !== '$pageview' && event !== '$pageleave') return null
  const language = languageFromPath(properties.$pathname)
  if (!language) return null

  // SDK attribution can include raw URLs, campaign values, and nested person properties.
  const safe = Object.fromEntries(Object.entries(properties).filter(([key]) => trafficProperties.has(key)))
  safe.$pathname = `/${language}`
  safe.$host = location.host
  safe.$current_url = location.origin + safe.$pathname
  const entry = languageFromPath(properties.$session_entry_pathname)
  if (entry) {
    safe.$session_entry_pathname = `/${entry}`
    safe.$session_entry_url = location.origin + safe.$session_entry_pathname
  }
  const previous = languageFromPath(properties.$prev_pageview_pathname)
  if (previous) safe.$prev_pageview_pathname = `/${previous}`
  const referrer = httpReferrer(document.referrer)
  safe.$referrer = referrer?.origin ?? '$direct'
  safe.$referring_domain = referrer?.hostname ?? '$direct'
  const entryReferrer = httpReferrer(properties.$session_entry_referrer)
  safe.$session_entry_referrer = entryReferrer?.origin ?? '$direct'
  safe.$session_entry_referring_domain = entryReferrer?.hostname ?? '$direct'
  return { event, uuid, timestamp, properties: safe }
}

function analyticsPersistence() {
  // Without writable local storage, the SDK would put the full entry URL in its cookie.
  const probe = 'paperkey.analytics.storage-check'
  try {
    localStorage.setItem(probe, '1')
    const writable = localStorage.getItem(probe) === '1'
    localStorage.removeItem(probe)
    return writable ? 'localStorage+cookie' : 'memory'
  } catch {
    return 'memory'
  }
}

async function loadClient() {
  const { default: posthog } = await import('posthog-js/dist/module.slim.no-external')
  return posthog.init(token, {
    api_host: location.origin,
    rewriteRequestPath(url) {
      if (url.pathname === '/e/') url.pathname = proxyPath
      return url
    },
    persistence: analyticsPersistence(),
    cross_subdomain_cookie: false,
    person_profiles: 'never',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: true,
    disable_session_recording: true,
    disable_capture_url_hashes: true,
    disable_scroll_properties: true,
    save_referrer: false,
    save_campaign_params: false,
    advanced_disable_flags: true,
    before_send: trafficEvent,
  })
}

let client: ReturnType<typeof loadClient> | undefined

export function capturePageview(pathname: string) {
  const language = languageFromPath(pathname)
  if (!language) return
  client ??= loadClient()
  void client.then(posthog => posthog.capture('$pageview', { $pathname: `/${language}` })).catch(() => {
    // A blocked analytics chunk must not interrupt the workspace.
  })
}
