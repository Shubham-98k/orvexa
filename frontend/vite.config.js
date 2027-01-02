import process from 'node:process'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'staging' || mode === 'cloudflare-production') {
    const { VITE_API_URL } = loadEnv(mode, process.cwd(), 'VITE_')
    const api = URL.canParse(VITE_API_URL) && new URL(VITE_API_URL)
    if (!api || api.protocol !== 'https:' || VITE_API_URL !== api.origin + '/api') {
      throw new Error('Set VITE_API_URL to https://<backend-host>/api in Cloudflare build variables.')
    }
    if (mode === 'cloudflare-production' && /(^|[.-])(staging|localhost)([.-]|$)/i.test(api.hostname)) {
      throw new Error('Use the production backend for VITE_API_URL.')
    }
  }

  const api = new URL(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL || 'http://localhost:5001/api')
  const policy = [
    "default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'",
    "form-action 'self'", "img-src 'self' https: data: blob:", "media-src 'self' blob: https:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self' ${api.origin} ${api.origin.replace(/^http/, 'ws')}`
  ].join('; ')
  return { plugins: [react(), tailwindcss(), {
    name: 'orvexa-csp', apply: 'build',
    // Workers Static Assets reads _headers from the build output.
    generateBundle() {
      this.emitFile({
        type: 'asset', fileName: '_headers',
        source: `/*\n  Content-Security-Policy: ${policy}; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`,
      })
    },
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
    }
  }] }
})
