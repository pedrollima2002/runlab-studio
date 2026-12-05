import { createClient } from '@supabase/supabase-js'

import { isPublicBrowserKey } from './supabase-public-key.ts'

function configuredClient() {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  const endpoint = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (!key || !endpoint || !isPublicBrowserKey(key)) return null
  try {
    const url = new URL(endpoint)
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.username || url.password || url.search || url.hash) return null
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null
    return createClient(endpoint, key, { auth: { flowType: 'pkce' } })
  } catch {
    return null
  }
}

export const supabase = configuredClient()
export const cloudUnavailableText = 'O acesso à conta ainda não está configurado neste ambiente. O Estúdio e as Análises continuam disponíveis como visitante.'

export function cloudError(error: unknown, fallback: string): string {
  const info = error as { code?: string; status?: number; message?: string } | null
  if (info?.code === '23505') return 'Já existe um registro com esses dados. Confira o histórico ou escolha outro nome.'
  if (info?.code === '42501' || info?.status === 403) return 'Permissão negada para esta operação.'
  if (info?.status === 401 || info?.code === 'session_not_found' || info?.code === 'PGRST303') return 'Sua sessão expirou. Entre novamente para continuar.'
  if (info?.code === 'invalid_credentials') return 'E-mail ou senha inválidos.'
  if (info?.code === 'email_not_confirmed') return 'Confirme seu e-mail antes de entrar.'
  if (info?.code === 'over_email_send_rate_limit' || info?.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (info?.code === 'weak_password') return 'A senha precisa atender aos requisitos de segurança do serviço.'
  if (!navigator.onLine || (info?.status === undefined && /fetch|network/i.test(info?.message ?? ''))) return 'Sem conexão com o serviço de conta. Seu trabalho local permanece disponível.'
  return fallback
}
