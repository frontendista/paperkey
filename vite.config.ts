import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localizedPages } from './scripts/localized-pages.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), localizedPages()],
  optimizeDeps: { include: ['@ui-sdk/react/agent', '@pdf-lib/fontkit', 'pdf-lib', 'pdfjs-dist'] },
})
