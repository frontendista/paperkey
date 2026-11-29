import { RouterProvider } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { router } from './app/router'
import { capturePageview, webAnalyticsEnabled } from './lib/web-analytics'
import './app/styles.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('Missing #root element')
}

if (webAnalyticsEnabled) {
  router.subscribe('onResolved', ({ pathChanged, toLocation }) => {
    if (pathChanged) capturePageview(toLocation.pathname)
  })
}

createRoot(root).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  </StrictMode>,
)
