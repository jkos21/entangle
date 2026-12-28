import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const PRODUCTION_CSP =
  "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;"

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

function productionCspPlugin(): Plugin {
  return {
    name: 'entangle-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta name="theme-color" content="#05070f" />',
        `<meta name="theme-color" content="#05070f" />\n    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), productionCspPlugin()],
  build: {
    assetsInlineLimit: 0,
  },
  server: {
    headers: ISOLATION_HEADERS,
  },
  preview: {
    headers: {
      ...ISOLATION_HEADERS,
      'Content-Security-Policy': PRODUCTION_CSP,
    },
  },
})
