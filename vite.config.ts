import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ['@ui-sdk/react/agent', '@pdf-lib/fontkit', 'pdf-lib', 'pdfjs-dist'] },
})
