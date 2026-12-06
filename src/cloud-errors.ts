export const signupEmailFeedback = 'Confira seu e-mail. Se houver confirmação pendente, abra o link neste navegador. Se o e-mail já estiver cadastrado, entre ou recupere a senha.'

const expired = new Set(['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'PGRST301', 'PGRST303'])
const deliveryLimited = new Set(['over_email_send_rate_limit', 'over_request_rate_limit', 'over_sms_send_rate_limit'])

export function cloudError(error: unknown, fallback: string): string {
  const { code = '', status, message = '', name } = (error ?? {}) as {
    code?: string; status?: number; message?: string; name?: string
  }
  if (code === '23505') return 'Já existe um registro com esses dados. Confira o histórico ou escolha outro nome.'
  if (code === 'invalid_credentials') return 'E-mail ou senha inválidos.'
  if (code === 'email_not_confirmed') return 'Confirme seu e-mail antes de entrar.'
  if (code === 'user_already_exists' || code === 'email_exists') {
    return signupEmailFeedback
  }
  if (code === 'otp_expired' || code === 'bad_code_verifier' || code === 'flow_state_expired') {
    return 'O link venceu ou foi aberto em outro navegador. Solicite outro link neste navegador.'
  }
  if (code === 'same_password') return 'Escolha uma senha diferente da atual.'
  if (code === 'weak_password') return 'A senha precisa atender aos requisitos de segurança do serviço.'
  if (deliveryLimited.has(code) || status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (expired.has(code) || name === 'AuthSessionMissingError' || status === 401) return 'Sua sessão expirou. Entre novamente para continuar.'
  if (code === '42501' || status === 403) return 'Permissão negada para esta operação.'
  if ((typeof navigator !== 'undefined' && navigator.onLine === false) || name === 'AuthRetryableFetchError'
    || (status === undefined && /fetch|network/i.test(message))) {
    return 'Sem conexão com o serviço de conta. Seu trabalho local permanece disponível.'
  }
  return fallback
}
