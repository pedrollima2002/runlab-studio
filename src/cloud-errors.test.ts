import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloudError } from './cloud-errors.ts'
import { isPublicSupabaseUrl } from './supabase-public-key.ts'

test('orienta a reautenticação para códigos de sessão do Auth e PostgREST', () => {
  for (const code of ['session_expired', 'refresh_token_not_found', 'PGRST301', 'PGRST303']) {
    assert.equal(cloudError({ code }, 'fallback'), 'Sua sessão expirou. Entre novamente para continuar.')
  }
})

test('mostra orientações de credenciais, confirmação, limite e recuperação sem detalhes sensíveis', () => {
  const cases = [
    ['invalid_credentials', /E-mail ou senha inválidos/], ['email_not_confirmed', /Confirme seu e-mail/],
    ['user_already_exists', /Se o e-mail já estiver cadastrado/], ['over_request_rate_limit', /Muitas tentativas/],
    ['otp_expired', /Solicite outro link/], ['same_password', /senha diferente/],
  ] as const
  for (const [code, expected] of cases) {
    const message = cloudError({ code, message: 'dados reservados' }, 'fallback')
    assert.match(message, expected)
    assert.doesNotMatch(message, /dados reservados/)
  }
  assert.equal(cloudError({ code: 'unknown', message: 'dados reservados' }, 'fallback'), 'fallback')
})

test('aceita URL pública HTTPS ou loopback local e recusa credenciais, parâmetros e fragmentos', () => {
  assert.equal(isPublicSupabaseUrl('https://fixture.supabase.co'), true)
  assert.equal(isPublicSupabaseUrl('http://127.0.0.1:5191'), true)
  for (const url of ['postgresql://user:password@example.test/db', 'https://user:password@example.test',
    'https://example.test/?token=private', 'https://example.test/#private', 'http://example.test', 'https://']) {
    assert.equal(isPublicSupabaseUrl(url), false)
  }
})
