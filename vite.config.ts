import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

import { isPublicBrowserKey } from './src/supabase-public-key.ts'

export default defineConfig(({ mode }) => {
  const key = loadEnv(mode, '.', 'VITE_SUPABASE_').VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (key && !isPublicBrowserKey(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY deve conter uma chave pública publishable ou anon.')
  }
  return { plugins: [tailwindcss()] }
})
