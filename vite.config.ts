import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

import { isPublicBrowserKey, isPublicSupabaseUrl } from './src/supabase-public-key.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_SUPABASE_')
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  const url = env.VITE_SUPABASE_URL?.trim()
  if (key && !isPublicBrowserKey(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY deve conter uma chave pública publishable ou anon.')
  }
  if (url && !isPublicSupabaseUrl(url)) {
    throw new Error('VITE_SUPABASE_URL deve conter a URL pública do projeto, sem credenciais ou parâmetros.')
  }
  return { plugins: [tailwindcss()] }
})
