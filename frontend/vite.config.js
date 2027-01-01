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

  return { plugins: [react(), tailwindcss()] }
})
