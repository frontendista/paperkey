import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: { baseURL },
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: 'pnpm dev --host 127.0.0.1 --port 4174 --strictPort',
    url: baseURL,
  },
})
