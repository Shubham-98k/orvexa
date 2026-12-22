import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'staging') {
    const { VITE_API_URL } = loadEnv(mode, process.cwd(), 'VITE_')
    const api = URL.parse(VITE_API_URL)
    if (!api || api.protocol !== 'https:' || VITE_API_URL !== api.origin + '/api') {
      throw new Error('Set VITE_API_URL to https://<staging-backend-host>/api in Cloudflare build variables.')
    }
  }

  return { plugins: [react(), tailwindcss()] }
})
