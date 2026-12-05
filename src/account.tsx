import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { cloudError, cloudUnavailableText, supabase } from './supabase.ts'

type AccountState = { session: Session | null; ready: boolean; recovery: boolean }
type AccountValue = AccountState & { completeRecovery: () => void }
const AccountContext = createContext<AccountValue>({ session: null, ready: false, recovery: false, completeRecovery: () => undefined })

export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountState>({ session: null, ready: supabase === null, recovery: false })
  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setAccount(current => ({ session, ready: true, recovery: !!session && (event === 'PASSWORD_RECOVERY' || current.recovery) }))
    })
    return () => subscription.unsubscribe()
  }, [])
  return <AccountContext.Provider value={{ ...account, completeRecovery: () => setAccount(current => ({ ...current, recovery: false })) }}>{children}</AccountContext.Provider>
}

export function useAccount() {
  const account = useContext(AccountContext)
  return { ...account, user: account.session?.user ?? null }
}

type Mode = 'login' | 'signup' | 'reset' | 'password'
const labels: Record<Mode, string> = { login: 'Entrar', signup: 'Criar conta', reset: 'Recuperar senha', password: 'Salvar nova senha' }

export function Login() {
  const { session, recovery, ready, completeRecovery } = useAccount()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [finishedRecovery, setFinishedRecovery] = useState(false)
  const [requestedMode, setRequestedMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const atRecoveryUrl = new URLSearchParams(search).has('recuperar')
  const mode = !finishedRecovery && session && (recovery || atRecoveryUrl) ? 'password'
    : atRecoveryUrl && !session ? 'reset' : requestedMode

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    setBusy(true)
    setFeedback('')
    try {
      if (mode === 'password') {
        const result = await supabase.auth.updateUser({ password })
        if (result.error) throw result.error
        completeRecovery()
        setFinishedRecovery(true)
        setPassword('')
        navigate('/perfil', { replace: true })
      } else if (mode === 'reset') {
        const result = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + '/entrar?recuperar=1' })
        if (result.error) throw result.error
        setFeedback('Se houver uma conta elegível, o link será enviado para o e-mail informado. Abra o link neste navegador.')
      } else if (mode === 'signup') {
        const result = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin + '/entrar' } })
        if (result.error) throw result.error
        if (result.data.session) navigate('/perfil')
        else setFeedback('Confira seu e-mail. Se houver uma confirmação pendente, abra o link neste navegador para ativar a conta.')
      } else {
        const result = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (result.error) throw result.error
        navigate('/perfil')
      }
    } catch (error) {
      setFeedback(cloudError(error, 'Não foi possível concluir a operação. Tente novamente.'))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div className="page-heading"><h1>Conta RUNLAB</h1><p>Salve suas atividades e modelos para acessar em outros dispositivos.</p></div>
    <section className="panel content-panel account-panel">
      {!supabase ? <p>{cloudUnavailableText}</p> : !ready ? <p role="status">Conferindo a sessão…</p> : session && mode !== 'password'
        ? <><p>Você entrou como {session.user.email}.</p><Link className="button" to="/perfil">Abrir perfil</Link></>
        : <form className="customization-stack" onSubmit={submit}>
          <h2>{labels[mode]}</h2>
          {atRecoveryUrl && !session && <p>O link de recuperação está inválido ou expirou. Peça um novo link.</p>}
          {mode !== 'password' && <label className="field">E-mail<input required type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>}
          {mode !== 'reset' && <label className="field">{mode === 'password' ? 'Nova senha' : 'Senha'}<input required type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'login' ? undefined : 8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} /></label>}
          <button className="button primary" type="submit" disabled={busy}>{busy ? 'Aguarde…' : labels[mode]}</button>
          {feedback && <p role="status">{feedback}</p>}
          {mode !== 'password' && <div className="draft-actions">{(['login', 'signup', 'reset'] as const).filter(item => item !== mode).map(item =>
            <button className="button" type="button" disabled={busy} key={item} onClick={() => {
              if (atRecoveryUrl) navigate('/entrar', { replace: true })
              setRequestedMode(item); setFeedback(''); setPassword('')
            }}>{labels[item]}</button>)}</div>}
        </form>}
      <Link className="button" to="/estudio">Continuar no Estúdio</Link>
    </section>
  </>
}

export function Profile() {
  const { user, ready } = useAccount()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  if (!user) return <><div className="page-heading"><h1>Perfil</h1></div><section className="panel content-panel account-panel">
    <p>{!supabase ? cloudUnavailableText : ready ? 'Entre para acessar seu perfil, preferências e dados salvos.' : 'Conferindo a sessão…'}</p>
    {supabase && <Link className="button primary" to="/entrar">Entrar</Link>}
  </section></>
  return <><div className="page-heading"><h1>Perfil</h1></div><section className="panel content-panel account-panel">
    <p>{user.email}</p>
    <ProfilePreferences key={user.id} owner={user.id} />
    <div className="draft-actions">
      <button className="button" disabled={busy} type="button" onClick={async () => {
        if (!supabase) return
        setBusy(true); setStatus('')
        try {
          const { error } = await supabase.auth.signOut({ scope: 'local' })
          if (error) throw error
        } catch (error) { setStatus(cloudError(error, 'Não foi possível sair da conta.')) }
        finally { setBusy(false) }
      }}>Sair</button>
      <button className="button danger-button" disabled={busy} type="button" onClick={async () => {
        if (!supabase || !window.confirm('Excluir permanentemente sua conta, atividades e modelos em nuvem? Seus rascunhos e modelos locais permanecerão no dispositivo.')) return
        setBusy(true); setStatus('')
        try {
          const result = await supabase.rpc('delete_own_runlab_account')
          if (result.error) throw result.error
          await supabase.auth.signOut({ scope: 'local' })
        } catch (error) { setStatus(cloudError(error, 'Não foi possível excluir sua conta.')) }
        finally { setBusy(false) }
      }}>Excluir conta e dados na nuvem</button>
    </div>
    {status && <p role="status">{status}</p>}
  </section></>
}

function ProfilePreferences({ owner }: { owner: string }) {
  const [name, setName] = useState('')
  const [sport, setSport] = useState('running')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    if (!supabase) return
    void supabase.from('profiles').select('display_name,preferred_sport').eq('owner_id', owner).abortSignal(controller.signal).maybeSingle()
      .then(({ data, error }) => {
        if (controller.signal.aborted) return
        if (data) { setName(data.display_name); setSport(data.preferred_sport) }
        if (error) setStatus(cloudError(error, 'Não foi possível carregar suas preferências.'))
        setReady(!error)
        setLoading(false)
      })
    return () => controller.abort()
  }, [owner])
  return <form className="customization-stack" onSubmit={async event => {
    event.preventDefault()
    if (!supabase || loading || !ready) return
    setLoading(true)
    try {
      const { error } = await supabase.from('profiles').upsert({ owner_id: owner, display_name: name.trim(), preferred_sport: sport })
      if (error) throw error
      setStatus('Perfil salvo.')
    } catch (error) { setStatus(cloudError(error, 'Não foi possível salvar o perfil.')) }
    finally { setLoading(false) }
  }}>
    <div className="field-grid">
      <label className="field">Nome de exibição<input disabled={!ready || loading} maxLength={64} value={name} onChange={event => setName(event.target.value)} /></label>
      <label className="field">Modalidade favorita<select disabled={!ready || loading} value={sport} onChange={event => setSport(event.target.value)}><option value="running">Corrida</option><option value="cycling">Ciclismo</option><option value="strength">Musculação</option></select></label>
    </div>
    <button className="button primary" disabled={loading || !ready} type="submit">Salvar perfil</button>
    {status && <p role="status">{status}</p>}
  </form>
}
