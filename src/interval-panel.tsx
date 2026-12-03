import { useMemo, useRef, useState, type FormEvent } from 'react'
import { formatChartPace, formatChartTime } from './activity-charts.tsx'
import { canExportIntervals, detectIntervals, replaceInterval, summarizeIntervals, type ExportableIntervals, type IntervalSelection } from './activity-intervals.ts'
import { chartPath, distanceSourceLabel, timeAtDistance, type ActivitySeries } from './activity-series.ts'
import type { NormalizedActivity } from './activity-types.ts'
import { IntervalCorrectionDialog } from './interval-correction.tsx'

const km = (meters: number | null) => meters === null || !Number.isFinite(meters) ? 'Indisponível' : `${(meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km`
const pace = (value: number | null) => value === null ? 'Indisponível' : formatChartPace(value)
const bpm = (value: number | null) => value === null ? '—' : `${Math.round(value)} bpm`
const suggestedSources = { marked: 'Marcações do arquivo', laps: 'Voltas e recuperação marcada', pace: 'Alternância de velocidade nas amostras', none: '' }

function parseLimit(value: string) {
  if (/^\d+:\d{2}$/.test(value)) {
    const [minutes, seconds] = value.split(':').map(Number)
    return seconds < 60 ? minutes * 60 + seconds : NaN
  }
  return value.trim() ? Number(value.replace(',', '.')) : NaN
}

export function IntervalPanel({ activity, series, onCreate }: { activity: NormalizedActivity; series: ActivitySeries; onCreate: (totals: ExportableIntervals) => void }) {
  const detection = useMemo(() => detectIntervals(series, activity.laps), [series, activity.laps])
  const initial = useMemo(() => detection.candidates.flatMap((item): IntervalSelection[] =>
    item.measured && detection.suggested.includes(item.id) ? [{ id: item.id, measured: item.measured }] : []), [detection])
  const [selection, setSelection] = useState(initial)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [correcting, setCorrecting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [basis, setBasis] = useState<'time' | 'distance'>('time')
  const serial = useRef(0)
  const totals = useMemo(() => summarizeIntervals(selection), [selection])
  const exportable = canExportIntervals(totals)
  const blockedNumbers = selection.flatMap((item, index) => totals?.issues.some(issue => issue.id === item.id) ? [index + 1] : [])
  const canAddRange = series.edges.some(edge => edge.continuous)
  const hasDistance = series.edges.some(edge => edge.from !== undefined && edge.to !== undefined && edge.to > edge.from)
  const paceLine = useMemo(() => chartPath(series.pace, p => p.seconds / series.end * 600, p => Math.min(74, p.value / 12)), [series])
  const candidatesRef = useRef<HTMLDetailsElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const selectedIds = new Set(selection.map(item => item.id))
  const correctionIndex = selection.findIndex(item => item.id === correcting)
  const correctionItem = selection[correctionIndex]
  const fullTime = activity.metrics.timerSeconds.value ?? activity.metrics.elapsedSeconds.value
  const fullDistance = activity.metrics.distanceMeters.value
  const fullPace = activity.metrics.paceSecondsPerKilometer.value

  function resetInputs() {
    setEditing(null)
    setStart('')
    setEnd('')
    setMessage('')
  }

  function toggleCandidate(id: string, range: { start: number; end: number }) {
    if (selectedIds.has(id)) {
      setSelection(selection.filter(item => item.id !== id))
      resetInputs()
      return
    }
    const next = replaceInterval(series, selection, id, range)
    if (next) {
      setSelection(next)
      setMessage('')
    } else setMessage('Este trecho se sobrepõe à seleção ou não tem amostras suficientes.')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = editing ?? `manual-${serial.current}`
    const limit = (value: string) => basis === 'distance'
      ? timeAtDistance(series, value.trim() ? Number(value.replace(',', '.')) : NaN) ?? NaN
      : parseLimit(value)
    const next = replaceInterval(series, selection, id, { start: limit(start), end: limit(end) })
    if (!next) {
      setMessage('Confira os limites e confirme que o trecho tem amostras contínuas e fica fora dos demais tiros selecionados.')
      return
    }
    if (!editing) serial.current++
    setSelection(next)
    resetInputs()
  }

  return <section className="panel content-panel advanced-panel interval-panel" aria-labelledby="interval-title">
    <h2 id="interval-title">Estímulos fortes</h2>
    {detection.source === 'none'
      ? <p className="muted">{!canAddRange ? 'Arquivo sem série temporal utilizável.' : series.pace.length < 8 ? 'Poucas amostras de ritmo para sugerir tiros. Você pode selecionar por tempo.' : 'Nenhuma alternância de esforço e recuperação atingiu os critérios de confiança. Você pode selecionar os tiros manualmente.'}</p>
      : <p>{detection.suggested.length} {detection.suggested.length === 1 ? 'possível estímulo identificado' : 'possíveis estímulos identificados'}. Revise a seleção antes de criar a figurinha. <span className="muted">{suggestedSources[detection.source]}.</span></p>}
    {([true, false] as const).map(isLap => {
      const candidates = detection.candidates.filter(item => item.id.startsWith('lap-') === isLap)
      return candidates.length > 0 && <details key={String(isLap)} className="interval-candidates" ref={isLap ? candidatesRef : undefined} open={!isLap || detection.source === 'laps' || detection.source === 'marked'}>
      <summary>{isLap ? `Voltas registradas no ${activity.source.format.toUpperCase()}` : 'Intervalos sugeridos'} ({candidates.length})</summary>
      <div className="metric-toggles">
        {candidates.map(item => <label key={item.id}>
          <input type="checkbox" checked={selectedIds.has(item.id)} disabled={!item.measured} onChange={() => toggleCandidate(item.id, item.range)} />
          <span>{item.label} · {item.measured ? `${formatChartTime(item.range.start)}–${formatChartTime(item.range.end)} · ${km(item.measured.meters)}` : 'amostras insuficientes'}</span>
        </label>)}
      </div>
    </details>})}
    {canAddRange && <form className="interval-form" onSubmit={submit}>
      <p className="muted">Série disponível até {formatChartTime(series.end)}. Toque duas vezes em pontos distintos da linha do tempo para marcar os limites.</p>
      <svg className="activity-chart interval-timeline" role="img" aria-label="Linha do tempo dos tiros" viewBox="0 0 600 80" preserveAspectRatio="none" onPointerDown={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const time = Math.round(Math.max(0, Math.min(series.end, (event.clientX - rect.left) / rect.width * series.end)))
        if (basis !== 'time' || !start || end) { setStart(String(time)); setEnd('') }
        else setEnd(String(time))
        setBasis('time')
      }}>
        {selection.map(item => <rect key={item.id} x={item.measured.start / series.end * 600} width={item.measured.seconds / series.end * 600} height="80" fill="#254d40" />)}
        <path d={paceLine} fill="none" stroke="#fb923c" vectorEffect="non-scaling-stroke" />
        {basis === 'time' && [start, end].map((value, index) => {
          const position = parseLimit(value) / series.end * 600
          return Number.isFinite(position) && <line key={index} x1={position} x2={position} y1="0" y2="80" stroke="#fff" />
        })}
      </svg>
      {hasDistance && <label className="field">Selecionar por <select value={basis} onChange={event => { setBasis(event.target.value === 'distance' ? 'distance' : 'time'); setStart(''); setEnd('') }}>
        <option value="time">Tempo decorrido</option><option value="distance">Distância acumulada</option>
      </select></label>}
      <div className="field-grid">
        <label className="field">{basis === 'time' ? 'Início (mm:ss ou segundos)' : 'Início (m)'}<input ref={startRef} required inputMode={basis === 'time' ? 'text' : 'decimal'} placeholder={basis === 'time' ? '14:03' : '1000'} value={start} onChange={event => setStart(event.target.value)} /></label>
        <label className="field">{basis === 'time' ? 'Fim (mm:ss ou segundos)' : 'Fim (m)'}<input required inputMode={basis === 'time' ? 'text' : 'decimal'} placeholder={basis === 'time' ? '15:43' : '1400'} value={end} onChange={event => setEnd(event.target.value)} /></label>
      </div>
      {editing && selection.some(item => item.id === editing && item.correction) &&
        <p className="muted">Salvar novos limites volta a usar as métricas calculadas para o trecho.</p>}
      <div className="interval-actions">
        <button className="button" type="submit">{editing ? 'Salvar limites' : 'Adicionar trecho'}</button>
        {editing && <button className="button" type="button" onClick={resetInputs}>Cancelar ajuste</button>}
      </div>
    </form>}
    <div className="interval-actions">
      <button className="button" type="button" onClick={() => { setSelection(initial); resetInputs() }}>Restaurar seleção inicial</button>
      <button className="button" type="button" disabled={!selection.length} onClick={() => { setSelection([]); resetInputs() }}>Limpar seleção</button>
    </div>
    {message && <p role="alert" className="field-error">{message}</p>}
    {selection.length > 0 && <ol className="selected-intervals">
      {selection.map(({ id, measured, correction }, index) => <li key={id}>
        <span><strong>Tiro {index + 1}</strong> · {formatChartTime(measured.start)}–{formatChartTime(measured.end)}<br />{km(correction?.meters ?? measured.meters)} · {formatChartTime(correction?.seconds ?? measured.seconds)} · {pace(correction?.pace ?? measured.pace)}{measured.heartRate !== null && ` · ${bpm(measured.heartRate)}`}{correction
          ? <small className="muted"> · Correção manual</small>
          : measured.meters !== null && <small className="muted"> · {measured.distanceSources.map(source => distanceSourceLabel[source]).join(' + ')}</small>}</span>
        {totals?.issues.some(issue => issue.id === id) && <p className="field-error">
          {totals.issues.some(issue => issue.id === id && issue.reason === 'distance')
            ? `Tiro ${index + 1}: ${measured.meters === 0 ? 'distância zero' : 'distância insuficiente para calcular o pace'}. Cobertura de distância: ${Math.min(100, Math.floor(measured.distanceCoverageSeconds / measured.seconds * 100))}%.`
            : `Tiro ${index + 1}: duração inválida.`} Ajuste os limites ou remova este tiro.
        </p>}
        <div className="interval-actions">
          <button className="button" aria-label={`Ajustar tiro ${index + 1}`} type="button" onClick={() => setCorrecting(id)}>Ajustar</button>
          <button className="button" aria-label={`Remover trecho ${index + 1}`} type="button" onClick={() => toggleCandidate(id, measured)}>Remover</button>
        </div>
      </li>)}
    </ol>}
    {correctionItem && <IntervalCorrectionDialog key={correctionItem.id} item={correctionItem} number={correctionIndex + 1}
      onClose={() => setCorrecting(null)}
      onSave={correction => {
        setSelection(current => current.map(item => item.id === correctionItem.id ? { ...item, correction } : item))
        resetInputs()
        setCorrecting(null)
      }}
      onTimestamps={() => {
        setCorrecting(null)
        setBasis('time')
        setEditing(correctionItem.id)
        setStart(String(correctionItem.measured.start))
        setEnd(String(correctionItem.measured.end))
        setMessage('')
        requestAnimationFrame(() => startRef.current?.focus())
      }} />}
    <div className="analysis-table-wrap"><table className="analysis-table"><thead><tr><th>Métrica</th><th>Treino completo</th><th>Só os tiros</th></tr></thead>
      <tbody>
        <tr><th scope="row">Repetições</th><td>—</td><td>{totals?.repetitions ?? '—'}</td></tr>
        <tr><th scope="row">Distância</th><td>{fullDistance === null ? '—' : km(fullDistance)}</td><td>{totals ? km(totals.meters) : '—'}{totals?.meters != null && <small>{totals.distanceSources.map(source => distanceSourceLabel[source]).join(' + ')}</small>}</td></tr>
        <tr><th scope="row">Tempo</th><td>{fullTime === null ? '—' : formatChartTime(fullTime)}{fullTime !== null && <small>{activity.metrics.timerSeconds.value !== null ? 'Cronômetro' : 'Decorrido'}</small>}</td><td>{totals ? formatChartTime(totals.seconds) : '—'}{totals && <small>{totals.manuallyCorrected ? 'Com correções manuais' : 'Decorrido'}</small>}</td></tr>
        <tr><th scope="row">Ritmo médio</th><td>{fullPace === null ? '—' : formatChartPace(fullPace)}</td><td>{totals ? pace(totals.pace) : '—'}</td></tr>
        <tr><th scope="row">FC média / máx.</th><td>{bpm(activity.metrics.averageHeartRateBpm.value)} / {bpm(activity.metrics.maximumHeartRateBpm.value)}</td><td>{totals ? `${bpm(totals.heartRate)} / ${bpm(totals.maximumHeartRate)}` : '—'}</td></tr>
      </tbody>
    </table></div>
    <p id="interval-export-help" className="muted" role="status">
      {totals
        ? exportable
          ? 'Os totais incluem os trechos selecionados. A média de FC depende da cobertura de amostras.'
          : blockedNumbers.length
            ? `Revise ${blockedNumbers.length === 1 ? 'o tiro' : 'os tiros'} ${blockedNumbers.join(', ')}. Use Ajustar ou Remover para liberar a figurinha.`
            : 'Os totais precisam de distância e tempo representáveis no Estúdio. Ajuste os limites dos trechos.'
        : canAddRange
          ? 'Nenhum tiro selecionado. Marque uma volta disponível ou informe o início e o fim de um tiro e clique em Adicionar trecho.'
          : 'O arquivo não tem registros temporais suficientes para selecionar tiros.'}
    </p>
    <div className="interval-actions">
      {!totals && detection.candidates.some(item => item.id.startsWith('lap-') && item.measured) &&
        <button type="button" className="button" onClick={() => {
          const details = candidatesRef.current
          if (!details) return
          details.open = true
          details.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus()
        }}>Escolher uma volta</button>}
      {!totals && canAddRange &&
        <button type="button" className="button" onClick={() => startRef.current?.focus()}>Selecionar tiro manualmente</button>}
    </div>
    <button type="button" className="button primary" aria-describedby="interval-export-help" disabled={!exportable} onClick={() => { if (exportable) onCreate(totals) }}>Criar figurinha dos tiros</button>
  </section>
}
