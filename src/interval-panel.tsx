import { useMemo, useRef, useState, type FormEvent } from 'react'
import { formatChartPace, formatChartTime } from './activity-charts.tsx'
import { detectIntervals, replaceInterval, summarizeIntervals, type IntervalSelection, type IntervalTotals } from './activity-intervals.ts'
import type { ActivitySeries } from './activity-series.ts'
import type { NormalizedActivity } from './activity-types.ts'

const km = (meters: number) => `${(meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km`
const bpm = (value: number | null) => value === null ? '—' : `${Math.round(value)} bpm`
const suggestedSources = { marked: 'Marcações do arquivo', laps: 'Voltas e recuperação marcada', pace: 'Alternância de velocidade nas amostras', none: '' }

export function IntervalPanel({ activity, series, onCreate }: { activity: NormalizedActivity; series: ActivitySeries; onCreate: (totals: IntervalTotals) => void }) {
  const detection = useMemo(() => detectIntervals(series, activity.laps), [series, activity.laps])
  const initial = useMemo(() => detection.candidates.flatMap((item): IntervalSelection[] =>
    item.measured && detection.suggested.includes(item.id) ? [{ id: item.id, measured: item.measured }] : []), [detection])
  const [selection, setSelection] = useState(initial)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const serial = useRef(0)
  const totals = useMemo(() => summarizeIntervals(selection), [selection])
  const exportable = totals !== null && totals.seconds >= .5 && totals.meters >= .0005
  const canAddRange = series.edges.some(edge => edge.from !== undefined && edge.to !== undefined && edge.to > edge.from)
  const candidatesRef = useRef<HTMLDetailsElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const selectedIds = new Set(selection.map(item => item.id))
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
    const next = replaceInterval(series, selection, id, { start: Number(start), end: Number(end) })
    if (start === '' || end === '' || !next) {
      setMessage('Confira os limites. O trecho precisa ter distância, amostras contínuas e ficar fora dos demais tiros selecionados.')
      return
    }
    if (!editing) serial.current++
    setSelection(next)
    resetInputs()
  }

  return <section className="panel content-panel advanced-panel interval-panel" aria-labelledby="interval-title">
    <h2 id="interval-title">Estímulos fortes</h2>
    {detection.source === 'none'
      ? <p className="muted">Sem sugestões confiáveis. Pode ser um treino contínuo ou um arquivo com poucas amostras. Use a seleção manual se houver cobertura de distância e tempo.</p>
      : <p>Intervalos sugeridos automaticamente — revise antes de utilizar. <span className="muted">{suggestedSources[detection.source]}.</span></p>}
    {detection.candidates.length > 0 && <details className="interval-candidates" ref={candidatesRef} open={detection.suggested.length > 0}>
      <summary>Voltas e sugestões disponíveis ({detection.candidates.length})</summary>
      <div className="metric-toggles">
        {detection.candidates.map(item => <label key={item.id}>
          <input type="checkbox" checked={selectedIds.has(item.id)} disabled={!item.measured} onChange={() => toggleCandidate(item.id, item.range)} />
          <span>{item.label} · {item.measured ? `${formatChartTime(item.range.start)}–${formatChartTime(item.range.end)} · ${km(item.measured.meters)}` : 'amostras insuficientes'}</span>
        </label>)}
      </div>
    </details>}
    {canAddRange && <form className="interval-form" onSubmit={submit}>
      <p className="muted">Informe os limites em segundos decorridos. Série disponível até {formatChartTime(series.end)}.</p>
      <div className="field-grid">
        <label className="field">Início (s)<input ref={startRef} type="number" required min="0" max={series.end} step="any" value={start} onChange={event => setStart(event.target.value)} /></label>
        <label className="field">Fim (s)<input type="number" required min="0" max={series.end} step="any" value={end} onChange={event => setEnd(event.target.value)} /></label>
      </div>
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
      {selection.map(({ id, measured }, index) => <li key={id}>
        <span><strong>Tiro {index + 1}</strong> · {formatChartTime(measured.start)}–{formatChartTime(measured.end)}<br />{km(measured.meters)} · {formatChartTime(measured.seconds)} · {formatChartPace(measured.pace)}{measured.heartRate !== null && ` · ${bpm(measured.heartRate)}`}</span>
        <div className="interval-actions">
          <button className="button" aria-label={`Editar trecho ${index + 1}`} type="button" onClick={() => { setEditing(id); setStart(String(measured.start)); setEnd(String(measured.end)); setMessage('') }}>Ajustar</button>
          <button className="button" aria-label={`Remover trecho ${index + 1}`} type="button" onClick={() => toggleCandidate(id, measured)}>Remover</button>
        </div>
      </li>)}
    </ol>}
    <div className="analysis-table-wrap"><table className="analysis-table"><thead><tr><th>Métrica</th><th>Treino completo</th><th>Só os tiros</th></tr></thead>
      <tbody>
        <tr><th scope="row">Repetições</th><td>—</td><td>{totals?.repetitions ?? '—'}</td></tr>
        <tr><th scope="row">Distância</th><td>{fullDistance === null ? '—' : km(fullDistance)}</td><td>{totals ? km(totals.meters) : '—'}</td></tr>
        <tr><th scope="row">Tempo</th><td>{fullTime === null ? '—' : formatChartTime(fullTime)}{fullTime !== null && <small>{activity.metrics.timerSeconds.value !== null ? 'Cronômetro' : 'Decorrido'}</small>}</td><td>{totals ? formatChartTime(totals.seconds) : '—'}{totals && <small>Decorrido</small>}</td></tr>
        <tr><th scope="row">Ritmo médio</th><td>{fullPace === null ? '—' : formatChartPace(fullPace)}</td><td>{totals ? formatChartPace(totals.pace) : '—'}</td></tr>
        <tr><th scope="row">FC média / máx.</th><td>{bpm(activity.metrics.averageHeartRateBpm.value)} / {bpm(activity.metrics.maximumHeartRateBpm.value)}</td><td>{totals ? `${bpm(totals.heartRate)} / ${bpm(totals.maximumHeartRate)}` : '—'}</td></tr>
      </tbody>
    </table></div>
    <p id="interval-export-help" className="muted" role="status">
      {totals
        ? exportable
          ? 'Os totais incluem os trechos selecionados. A média de FC depende da cobertura de amostras.'
          : 'A seleção é curta demais para o formato de distância e tempo do Estúdio. Ajuste os limites dos trechos.'
        : canAddRange
          ? 'Nenhum tiro selecionado. Marque uma volta disponível ou informe o início e o fim de um tiro e clique em Adicionar trecho.'
          : 'O arquivo não tem amostras de distância e tempo suficientes para selecionar tiros.'}
    </p>
    <div className="interval-actions">
      {!totals && detection.candidates.some(item => item.measured) &&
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
