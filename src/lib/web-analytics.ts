import posthog, { type CaptureResult } from 'posthog-js/dist/module.slim.no-external'
import { AnalyticsExtensions } from 'posthog-js/dist/extension-bundles'
import 'posthog-js/dist/web-vitals'
import { languageFromPath, siteUrl } from './i18n/pages'

const liveSite = location.origin === new URL(siteUrl).origin
const token = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN ??
  (liveSite ? import.meta.env.VITE_POSTHOG_LIVE_PROJECT_TOKEN : undefined)
const proxyPath = import.meta.env.VITE_POSTHOG_PROXY_PATH

const trafficProperties = new Set([
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$process_person_profile',
  '$pageview_id', '$prev_pageview_id', '$prev_pageview_duration', '$lib', '$lib_version',
  '$browser', '$browser_version', '$os', '$os_version', '$device_type', '$screen_width', '$screen_height',
])

const webVitalValues = ['$web_vitals_LCP_value', '$web_vitals_INP_value', '$web_vitals_CLS_value', '$web_vitals_FCP_value']

function httpUrl(value: unknown) {
  if (typeof value !== 'string' || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol === 'https:' || url.protocol === 'http:') return url
}

function trafficEvent({ event, uuid, timestamp, properties }: CaptureResult): CaptureResult | null {
  if (event !== '$pageview' && event !== '$pageleave' && event !== '$web_vitals') return null
  // The SDK can flush a measurement after the visitor changes language.
  const pathname = event === '$web_vitals' ? httpUrl(properties.$current_url)?.pathname : properties.$pathname
  const language = languageFromPath(pathname) ?? languageFromPath(properties.$pathname)
  if (!language && event !== '$web_vitals') return null

  // SDK attribution can include raw URLs, campaign values, and nested person properties.
  const safe = Object.fromEntries(Object.entries(properties).filter(([key]) => trafficProperties.has(key)))
  if (event === '$web_vitals') {
    for (const key of webVitalValues) {
      if (Number.isFinite(properties[key])) safe[key] = properties[key]
    }
  }
  safe.$pathname = language ? `/${language}` : '/'
  safe.$host = location.host
  safe.$current_url = location.origin + safe.$pathname
  const entry = languageFromPath(properties.$session_entry_pathname)
  if (entry) {
    safe.$session_entry_pathname = `/${entry}`
    safe.$session_entry_url = location.origin + safe.$session_entry_pathname
  }
  const previous = languageFromPath(properties.$prev_pageview_pathname)
  if (previous) safe.$prev_pageview_pathname = `/${previous}`
  const referrer = httpUrl(document.referrer)
  safe.$referrer = referrer?.origin ?? '$direct'
  safe.$referring_domain = referrer?.hostname ?? '$direct'
  const entryReferrer = httpUrl(properties.$session_entry_referrer)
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

function loadClient() {
  if (!import.meta.env.PROD || !token || !proxyPath?.startsWith('/')) return
  return posthog.init(token, {
    __extensionClasses: { webVitalsAutocapture: AnalyticsExtensions.webVitalsAutocapture },
    capture_exceptions: false,
    capture_performance: { web_vitals: true, web_vitals_attribution: false },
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

export const analyticsClient = loadClient()
