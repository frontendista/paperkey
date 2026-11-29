import { PostHogProvider, usePostHog } from '@posthog/react/slim'
import { RouterProvider, useRouterState } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { router } from './app/router'
import { analyticsClient } from './lib/web-analytics'
import { languageFromPath } from './lib/i18n/pages'
import './app/styles.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('Missing #root element')
}

function Pageviews() {
  const client = usePostHog()
  const pathname = useRouterState({ router, select: state => state.resolvedLocation?.pathname })
  useEffect(() => {
    const language = pathname && languageFromPath(pathname)
    if (language) client.capture('$pageview', { $pathname: `/${language}` })
  }, [client, pathname])
  return null
}

const app = (
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  </StrictMode>
)

createRoot(root).render(analyticsClient ? (
  <PostHogProvider client={analyticsClient}>
    <Pageviews />
    {app}
  </PostHogProvider>
) : app)
