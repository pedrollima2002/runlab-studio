import { useMemo, useState } from 'react'
import { chartPath, distanceSourceLabel, kilometerSplits, type ActivitySeries, type ChartPoint } from './activity-series.ts'

export function formatChartPace(value: number): string {
  const seconds = Math.round(value)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min/km`
}

export function formatChartTime(value: number): string {
  const seconds = Math.round(value)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function closestPoint(points: ChartPoint[], time: number) {
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const middle = Math.floor((lo + hi) / 2)
    if (points[middle].seconds < time) lo = middle + 1
    else hi = middle
  }
  return lo > 0 && time - points[lo - 1].seconds < points[lo].seconds - time ? points[lo - 1] : points[lo]
}

function ActivityChart({ points, pace, cycling, end }: { points: ChartPoint[]; pace?: boolean; cycling?: boolean; end: number }) {
  const [cursor, setCursor] = useState<number | null>(null)
  const format = pace ? formatChartPace : cycling ? (speed: number) => `${speed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h` : (bpm: number) => `${Math.round(bpm)} bpm`
  const title = pace ? 'Ritmo ao longo da corrida' : cycling ? 'Velocidade ao longo do pedal' : 'Frequência cardíaca ao longo da atividade'
  const drawing = useMemo(() => {
    let min = Infinity
    let max = -Infinity
    for (const point of points) {
      min = Math.min(min, point.value)
      max = Math.max(max, point.value)
    }
    const x = (point: ChartPoint) => 8 + 584 * point.seconds / Math.max(1, end)
    const y = (point: ChartPoint) => {
      const ratio = min === max ? .5 : (point.value - min) / (max - min)
      return 8 + 104 * (pace ? ratio : 1 - ratio)
    }
    return { min, max, x, y, path: chartPath(points, x, y) }
  }, [points, pace, end])
  const selected = cursor === null ? undefined : closestPoint(points, cursor)
  return <section className="panel content-panel advanced-panel">
    <h2>{title}</h2>
    {points.length < 2 ? <p className="muted">{pace || cycling ? 'Amostras insuficientes para traçar o gráfico.' : 'Amostras de frequência cardíaca insuficientes para o gráfico.'}</p> : <>
      <p className="muted">{pace ? 'Velocidade registrada ou ritmo derivado da distância e do tempo entre amostras. Ritmos mais rápidos ficam acima.' : cycling ? 'Velocidade registrada ou derivada da distância e do tempo entre amostras.' : 'Amostras registradas em bpm. Média e máxima do treino estão no resumo.'}</p>
      <div className="chart-axis"><span>{format(pace ? drawing.min : drawing.max)}</span><span>{format(pace ? drawing.max : drawing.min)}</span></div>
      <svg className="activity-chart" viewBox="0 0 600 120" role="img" aria-label={title} onPointerDown={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const ratio = ((event.clientX - rect.left) / rect.width * 600 - 8) / 584
        setCursor(Math.max(0, Math.min(end, ratio * end)))
      }} preserveAspectRatio="none">
        <path d="M8 8H592 M8 60H592 M8 112H592" stroke="currentColor" opacity=".22" />
        <path d={drawing.path} fill="none" stroke={pace || cycling ? '#fb923c' : '#fb7185'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {selected && <circle cx={drawing.x(selected)} cy={drawing.y(selected)} r="5" fill="white" />}
      </svg>
      <label className="range-field">Tempo decorrido · toque no gráfico ou ajuste o cursor
        <input type="range" min={0} max={end} step="any" value={cursor ?? 0} onChange={event => setCursor(Number(event.target.value))} />
      </label>
      <output className="chart-reading">{selected ? `Amostra ${formatChartTime(selected.seconds)} · ${format(selected.value)}${selected.source ? selected.source === 'speed' ? ' · velocidade registrada' : ' · derivado de distância e tempo' : ''}` : `0:00 a ${formatChartTime(end)}`}</output>
    </>}
  </section>
}

export function CyclingCharts({ series }: { series: ActivitySeries }) {
  const speed = useMemo(() => series.pace.map(point => ({ ...point, value: 3600 / point.value })), [series])
  return <div className="activity-chart-grid">
    <ActivityChart points={speed} cycling end={series.end} />
    <ActivityChart points={series.heartRate} end={series.end} />
  </div>
}

export function ActivityCharts({ series, totalMeters }: { series: ActivitySeries; totalMeters: number | null }) {
  const splits = useMemo(() => kilometerSplits(series), [series])
  const full = splits.filter(split => !split.partial)
  const fastest = full.reduce<typeof full[number] | undefined>((best, split) => !best || split.pace < best.pace ? split : best, undefined)
  const slowest = full.reduce<typeof full[number] | undefined>((worst, split) => !worst || split.pace > worst.pace ? split : worst, undefined)
  const covered = splits.reduce((total, split) => total + split.meters, 0)
  return <>
    <div className="activity-chart-grid">
      <ActivityChart points={series.pace} pace end={series.end} />
      <ActivityChart points={series.heartRate} end={series.end} />
    </div>
    <section className="panel content-panel advanced-panel">
      <h2>Parciais por quilômetro</h2>
      <p className="muted">Tempo decorrido entre os cruzamentos de distância, incluindo pausas quando registradas no trecho. Lacunas sem cobertura ficam de fora.</p>
      {splits.length ? <div className="analysis-table-wrap"><table className="analysis-table"><thead><tr><th>Trecho</th><th>Tempo</th><th>Ritmo</th><th>FC média</th></tr></thead>
        <tbody>{splits.map(split => <tr key={split.kilometer}><th scope="row">{split.partial ? `Km ${split.kilometer} · ${Math.round(split.meters)} m` : `Km ${split.kilometer}`}{split.distanceSources.some(source => source !== 'record') && <small>{split.distanceSources.map(source => distanceSourceLabel[source]).join(' + ')}</small>}</th><td>{formatChartTime(split.seconds)}</td><td>{formatChartPace(split.pace)}</td><td>{split.heartRate === null ? '—' : `${Math.round(split.heartRate)} bpm`}</td></tr>)}</tbody>
      </table></div> : <p>Amostras insuficientes para calcular parciais.</p>}
      {totalMeters !== null && totalMeters - covered > 1 && <p className="muted">As parciais cobrem {(covered / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} km dos {(totalMeters / 1000).toLocaleString('pt-BR')} km do resumo.</p>}
      {fastest && slowest && full.length > 1 && <p>Entre os quilômetros completos, o mais rápido foi o {fastest.kilometer} ({formatChartPace(fastest.pace)}) e o mais lento foi o {slowest.kilometer} ({formatChartPace(slowest.pace)}). Variação de {formatChartTime(slowest.pace - fastest.pace)} por km.</p>}
    </section>
  </>
}
