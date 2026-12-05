import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAccount } from './account.tsx'
import { activityRecord, enduranceEvolution, exerciseEvolution, historyId, weeklyFrequency, type HistoryDraft } from './activity-history-data.ts'
import { formatPace } from './pace.ts'
import { isWorkout, muscleNames, sportNames, summarizeWorkout, type Sport, type SportActivity } from './sports.ts'
import { formatActivityDate } from './studio-config.ts'
import { cloudError, cloudUnavailableText, supabase } from './supabase.ts'

const PAGE_SIZE = 12
const EVOLUTION_LIMIT = 60

type Row = {
  id: string
  sport: Sport
  title: string
  activity_date: string | null
  duration_seconds: number | null
  source: SportActivity['source']
  notes?: string
  metrics: SportActivity['metrics']
}

function fromRow(row: Row): SportActivity {
  // The migration validates the shape and the discriminator before insertion.
  return { id: row.id, sport: row.sport, title: row.title, date: row.activity_date ?? '', durationSeconds: row.duration_seconds,
    source: row.source, notes: row.notes, metrics: row.metrics } as SportActivity
}

function formatKm(value: number) {
  return `${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = String(Math.floor(seconds) % 60).padStart(2, '0')
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`
}

function activitySummary(activity: SportActivity) {
  const time = activity.durationSeconds ? formatTime(activity.durationSeconds) : ''
  if (activity.sport === 'strength') {
    const workout = { exercises: activity.metrics.exercises, notes: activity.notes ?? '' }
    const sets = isWorkout(workout) ? summarizeWorkout(workout).sets : 0
    return [`${activity.metrics.exercises.length} exercícios`, `${sets} séries`, time].filter(Boolean).join(' · ')
  }
  const performance = activity.sport === 'running' ? `${formatPace(Math.round(activity.metrics.paceSecondsPerKm))} min/km`
    : `${activity.metrics.speedKmh.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h`
  return [formatKm(activity.metrics.distanceMeters), time, performance].filter(Boolean).join(' · ')
}

export function SaveActivity({ activity }: { activity: HistoryDraft | null }) {
  const { user } = useAccount()
  if (!user) return null
  return <SaveOwnedActivity key={user.id} owner={user.id} activity={activity} />
}

function SaveOwnedActivity({ owner, activity }: { owner: string; activity: HistoryDraft | null }) {
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState({ key: '', message: '' })
  const key = activity ? JSON.stringify(activityRecord(activity)) : ''
  return <div className="save-cloud">
    {activity && <p className="field-help">{activity.sport === 'strength' ? 'Serão salvos o resumo, os exercícios, as séries e as observações cadastradas.' : 'Serão salvos os dados e as métricas do resumo.'} Arquivos, fotos e coordenadas GPS ficam neste dispositivo.</p>}
    <button className="button" disabled={busy || !activity} type="button" onClick={async () => {
      if (!supabase || !activity || busy) return
      setBusy(true); setFeedback({ key, message: '' })
      try {
        const id = await historyId(activity)
        const { error } = await supabase.from('activities').insert({ ...activityRecord(activity), owner_id: owner, id })
        if (error) throw error
        setFeedback({ key, message: 'Atividade salva em Meu Histórico.' })
      } catch (error) { setFeedback({ key, message: cloudError(error, 'Não foi possível salvar a atividade. A edição local permanece disponível.') }) }
      finally { setBusy(false) }
    }}>Salvar atividade no histórico</button>
    {feedback.key === key && feedback.message && <p role="status">{feedback.message}</p>}
  </div>
}

export function History() {
  const { ready, user } = useAccount()
  return <>
    <div className="page-heading"><h1>Meu Histórico</h1><p>Consulte suas atividades salvas e acompanhe sua evolução por modalidade.</p></div>
    {user ? <OwnedHistory key={user.id} owner={user.id} />
      : <section className="panel content-panel account-panel"><p>{!supabase ? cloudUnavailableText
        : !ready ? 'Conferindo a sessão…' : 'Entre para consultar as atividades que você escolheu salvar na conta.'}</p>
        {supabase && ready && <Link className="button primary" to="/entrar">Entrar</Link>}
        <Link className="button" to="/analises">Abrir Análises</Link></section>}
  </>
}

function OwnedHistory({ owner }: { owner: string }) {
  const [sport, setSport] = useState<Sport | ''>('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [oldest, setOldest] = useState(false)
  const [page, setPage] = useState(0)
  const [reload, setReload] = useState(0)
  const [details, setDetails] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ rows: SportActivity[]; count: number; message: string } | null>(null)
  const invalidRange = !!(from && to && from > to)
  useEffect(() => {
    if (!supabase || invalidRange) return
    const controller = new AbortController()
    const client = supabase
    const timer = window.setTimeout(async () => {
      setResult(null)
      try {
        let query = client.from('activities').select('id,sport,title,activity_date,duration_seconds,source,notes,metrics', { count: 'exact' }).eq('owner_id', owner)
        if (sport) query = query.eq('sport', sport)
        if (search.trim()) query = query.ilike('title', `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`)
        if (from) query = query.gte('activity_date', from)
        if (to) query = query.lte('activity_date', to)
        const { data, count, error } = await query.order('activity_date', { ascending: oldest, nullsFirst: false })
          .order('id').range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1).abortSignal(controller.signal)
        if (error) throw error
        if (!controller.signal.aborted) setResult({ rows: (data as Row[]).map(fromRow), count: count ?? 0, message: '' })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ rows: [], count: 0, message: cloudError(error, 'Não foi possível carregar o histórico.') })
      }
    }, 190)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [owner, sport, search, from, to, oldest, page, reload, invalidRange])
  function changeFilter(update: () => void) {
    setDetails(''); setPage(0); setResult(null); update()
  }
  async function deleteActivity(activity: SportActivity) {
    if (!supabase || busy || !window.confirm(`Excluir “${activity.title}” do histórico?`)) return
    setBusy(true); setFeedback('')
    try {
      const { error } = await supabase.from('activities').delete().eq('owner_id', owner).eq('id', activity.id)
      if (error) throw error
      if (page && result?.rows.length === 1) setPage(page - 1)
      setDetails(''); setResult(null); setReload(value => value + 1); setFeedback('Atividade excluída.')
    } catch (error) { setFeedback(cloudError(error, 'Não foi possível excluir a atividade.')) }
    finally { setBusy(false) }
  }
  return <div className="activity-results">
    <section className="panel content-panel customization-stack">
      <div className="field-grid">
        <label className="field">Buscar pelo nome<input type="search" maxLength={80} value={search} onChange={event => changeFilter(() => setSearch(event.target.value))} /></label>
        <label className="field">Modalidade<select aria-label="Filtrar por modalidade" value={sport} onChange={event => changeFilter(() => setSport(event.target.value as Sport | ''))}>
          <option value="">Todas</option>{(Object.keys(sportNames) as Sport[]).map(item => <option key={item} value={item}>{sportNames[item]}</option>)}
        </select></label>
        <label className="field">De<input type="date" value={from} onChange={event => changeFilter(() => setFrom(event.target.value))} /></label>
        <label className="field">Até<input type="date" value={to} min={from || undefined} onChange={event => changeFilter(() => setTo(event.target.value))} /></label>
        <label className="field">Ordenar<select value={oldest ? 'oldest' : 'newest'} onChange={event => changeFilter(() => setOldest(event.target.value === 'oldest'))}>
          <option value="newest">Mais recentes</option><option value="oldest">Mais antigas</option>
        </select></label>
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {invalidRange ? <p role="status">A data final precisa ser igual ou posterior à inicial.</p>
        : !result ? <p role="status">Carregando atividades…</p>
        : result.message ? <><p role="status">{result.message}</p><button className="button" type="button" onClick={() => { setResult(null); setReload(value => value + 1) }}>Tentar novamente</button></>
        : !result.rows.length ? <p>Nenhuma atividade encontrada.</p>
        : <>
          <ul className="history-list">{result.rows.map(activity => <li key={activity.id}>
            <div><h2>{activity.title}</h2><p>{sportNames[activity.sport]} · {formatActivityDate(activity.date) ?? 'Data não informada'} · {activity.source === 'manual' ? 'Manual' : activity.source.toUpperCase()}</p>
              <p>{activitySummary(activity)}</p></div>
            <div className="draft-actions">
              <button className="button" type="button" aria-expanded={details === activity.id} onClick={() => setDetails(details === activity.id ? '' : activity.id)}>{details === activity.id ? 'Ocultar detalhes' : 'Ver detalhes'}</button>
              <button className="button danger-button" disabled={busy} type="button" onClick={() => void deleteActivity(activity)}>Excluir atividade</button>
            </div>
            {details === activity.id && <HistoryDetails activity={activity} />}
          </li>)}</ul>
          <div className="draft-actions" aria-label="Paginação do histórico">
            <button className="button" type="button" disabled={page === 0} onClick={() => changePage(page - 1)}>Anterior</button>
            <span>Página {page + 1} de {Math.max(1, Math.ceil(result.count / PAGE_SIZE))}</span>
            <button className="button" type="button" disabled={(page + 1) * PAGE_SIZE >= result.count} onClick={() => changePage(page + 1)}>Próxima</button>
          </div>
        </>}
    </section>
    <details className="panel"><summary>Evolução por modalidade</summary><div className="group-body">
      <Evolution owner={owner} reload={reload} />
    </div></details>
  </div>

  function changePage(next: number) {
    setDetails(''); setResult(null); setPage(next)
  }
}

function HistoryDetails({ activity }: { activity: SportActivity }) {
  const metrics = activity.metrics
  if (activity.sport === 'strength') {
    return <div className="history-detail">
      {activity.notes && <p>{activity.notes}</p>}
      <ul>{activity.metrics.exercises.map((exercise, index) => <li key={index}>
        <strong>{exercise.name}</strong> · {[exercise.primary, ...exercise.secondary].map(group => muscleNames[group]).join(', ')}
        <ol>{exercise.sets.map((set, number) => <li key={number}>{set.reps} repetições{set.load !== '' && ` · ${set.load} ${exercise.unit}`}</li>)}</ol>
      </li>)}</ul>
    </div>
  }
  const endurance = activity.metrics
  const optional = [
    ['FC média', endurance.heartRate, 'bpm'], ['FC máxima', endurance.maximumHeartRate, 'bpm'],
    ['Subida acumulada', endurance.elevation, 'm'], ['Descida acumulada', endurance.descent, 'm'],
    ...(activity.sport === 'cycling' ? [['Velocidade máxima registrada', activity.metrics.maximumSpeedKmh, 'km/h'], ['Cadência média', activity.metrics.cadence, 'rpm'], ['Potência média', activity.metrics.power, 'W']]
      : [['Tiros selecionados', activity.metrics.shots, '']]),
  ] as const
  return <div className="history-detail"><dl>
    {optional.map(([label, value, unit]) => value != null && <div key={label}><dt>{label}</dt><dd>{value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} {unit}</dd></div>)}
    {(['elapsedSeconds', 'timerSeconds', 'movingSeconds'] as const).map((key, index) => {
      const time = endurance[key]
      return time != null && <div key={key}><dt>{['Tempo decorrido', 'Tempo de cronômetro', 'Tempo em movimento'][index]}</dt><dd>{formatTime(time)}</dd></div>
    })}
  </dl>
  {'timeBasis' in metrics && <p>Base do cálculo: {metrics.timeBasis === 'timer' ? 'cronômetro' : 'tempo decorrido'}.</p>}
  </div>
}

function Evolution({ owner, reload }: { owner: string; reload: number }) {
  const [sport, setSport] = useState<Sport>('running')
  const [exercise, setExercise] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [retry, setRetry] = useState(0)
  const [data, setData] = useState<{ rows: SportActivity[]; total: number; error: string } | null>(null)
  useEffect(() => {
    if (!supabase || !enabled) return
    const controller = new AbortController()
    void supabase.from('activities').select('id,sport,title,activity_date,duration_seconds,source,metrics', { count: 'exact' })
      .eq('owner_id', owner).eq('sport', sport).order('activity_date', { ascending: false, nullsFirst: false }).order('id').limit(EVOLUTION_LIMIT)
      .abortSignal(controller.signal).then(({ data: rows, error, count }) => {
        if (!controller.signal.aborted) setData({ rows: (rows as Row[] | null)?.map(fromRow) ?? [], total: count ?? 0,
          error: error ? cloudError(error, 'Não foi possível carregar a evolução.') : '' })
      })
    return () => controller.abort()
  }, [owner, sport, enabled, reload, retry])
  const endurance = useMemo(() => enduranceEvolution(data?.rows.filter(item => item.sport !== 'strength') ?? []), [data])
  const lifting = useMemo(() => exerciseEvolution(data?.rows.filter(item => item.sport === 'strength') ?? []), [data])
  const selected = lifting.get(exercise) ?? lifting.values().next().value
  const frequency = weeklyFrequency(data?.rows ?? [])
  return <div className="customization-stack">
    <label className="field">Modalidade para evolução<select value={sport} onChange={event => {
      setData(null); setExercise(''); setSport(event.target.value as Sport); setEnabled(true)
    }}>{(Object.keys(sportNames) as Sport[]).map(item => <option key={item} value={item}>{sportNames[item]}</option>)}</select></label>
    {!enabled ? <button className="button" type="button" onClick={() => setEnabled(true)}>Carregar evolução</button>
      : !data ? <p role="status">Carregando evolução…</p>
      : data.error ? <><p role="status">{data.error}</p><button className="button" type="button" onClick={() => { setData(null); setRetry(value => value + 1) }}>Tentar novamente</button></>
      : !data.rows.length ? <p>Nenhuma atividade salva nesta modalidade.</p>
      : <>
        <p>{data.total} {sport === 'strength' ? 'sessões salvas' : 'atividades salvas'}. Métricas dos {data.rows.length} registros mais recentes.</p>
        <Trend label="Sessões por semana" points={frequency.map(item => ({ date: item.date, value: item.count }))} />
        {sport === 'strength' ? <>
          {selected && <><label className="field">Exercício e unidade<select value={exercise || lifting.keys().next().value} onChange={event => setExercise(event.target.value)}>
            {[...lifting.entries()].map(([key, info]) => <option key={key} value={key}>{info.name} · {info.unit}</option>)}
          </select></label>
          <Trend label={`Maior carga por sessão (${selected.unit})`} points={selected.records.flatMap(item => item.load === null ? [] : [{ date: item.date, value: item.load }])} />
          <Trend label="Repetições por sessão" points={selected.records.map(item => ({ date: item.date, value: item.reps }))} /></>}
        </> : <>
          <p>Distância acumulada na amostra: {formatKm(endurance.distance)}.</p>
          <Trend label="Distância por atividade (km)" points={data.rows.flatMap(item => item.sport === 'strength' || !item.date ? [] : [{ date: item.date, value: item.metrics.distanceMeters / 1000 }])} />
          {endurance.comparable.length >= 2 && <>
            <p>{endurance.comparable.length} atividades comparáveis, com a mesma origem e base de tempo e distância até 10% acima ou abaixo da mais recente.</p>
            {sport === 'running' && endurance.pace !== null ? <>
              <p>Pace combinado: {formatPace(Math.round(endurance.pace))} min/km.</p>
              <Trend label="Pace comparável (segundos por km)" points={endurance.comparable.flatMap(item => item.sport === 'running' ? [{ date: item.date, value: item.metrics.paceSecondsPerKm }] : [])} />
            </> : sport === 'cycling' && endurance.speed !== null && <>
              <p>Velocidade média combinada: {endurance.speed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h.</p>
              <Trend label="Velocidade comparável (km/h)" points={endurance.comparable.flatMap(item => item.sport === 'cycling' ? [{ date: item.date, value: item.metrics.speedKmh }] : [])} />
            </>}
          </>}
        </>}
        <p className="field-help">Os gráficos usam registros datados e descrevem o que foi registrado na amostra.</p>
      </>}
  </div>
}

function Trend({ label, points }: { label: string; points: { date: string; value: number }[] }) {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date))
  if (!sorted.length) return null
  const maximum = Math.max(1, ...sorted.map(item => item.value))
  const first = Date.parse(sorted[0].date)
  const last = Date.parse(sorted[sorted.length - 1].date)
  const coords = sorted.map(({ date, value }) => ({ x: last > first ? 12 + (Date.parse(date) - first) / (last - first) * 456 : 240, y: 100 - value / maximum * 88 }))
  return <figure className="history-trend"><figcaption>{label}</figcaption>
    <svg viewBox="0 0 480 112" role="img" aria-label={label}>
      <path d="M12 100H468" stroke="currentColor" opacity=".3" />
      <polyline points={coords.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#fb923c" strokeWidth="3" />
      {coords.map((point, index) => <circle cx={point.x} cy={point.y} r="3" fill="#fb923c" key={index}><title>{formatActivityDate(sorted[index].date)} · {sorted[index].value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</title></circle>)}
    </svg>
    <small>{formatActivityDate(sorted[0].date)} — {formatActivityDate(sorted[sorted.length - 1].date)}</small>
  </figure>
}
