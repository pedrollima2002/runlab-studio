import { createClient } from '@supabase/supabase-js'

import { isPublicBrowserKey, isPublicSupabaseUrl } from './supabase-public-key.ts'

function configuredClient() {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  const endpoint = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (!key || !endpoint || !isPublicBrowserKey(key) || !isPublicSupabaseUrl(endpoint)) return null
  try {
    return createClient(endpoint, key, { auth: { flowType: 'pkce' } })
  } catch {
    return null
  }
}

export const supabase = configuredClient()
export const cloudUnavailableText = 'O acesso à conta ainda não está configurado neste ambiente. O Estúdio e as Análises continuam disponíveis como visitante.'

export { cloudError } from './cloud-errors.ts'
