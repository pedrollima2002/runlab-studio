import { useAccount } from './account.tsx'
import { activityForHistory } from './activity-history-data.ts'
import { SaveActivity } from './history.tsx'
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Activity, AlertTriangle, CheckCircle2, FileCheck2, FileUp, HeartPulse, LoaderCircle, LockKeyhole, RotateCcw, Route, Sparkles, Timer, Trash2 } from 'lucide-react'
import { ActivityImportError, importActivityFile, MAX_ACTIVITY_FILE_BYTES } from './activity-import.ts'
import { adaptActivityToStudio, canTransferActivityToStudio } from './activity-to-studio.ts'
import type { ActivityMetric, NormalizedActivity } from './activity-types.ts'
import { createDefaultEditorState, createEmptyEditorState, DRAFT_STORAGE_KEY, isMeaningfullyEdited } from './studio-config.ts'
import { clearImportedSessionMark, markImportedSession, useStudioSession } from './studio-session.tsx'
import { createRouteDrawing, extractActivityRoute } from './route-geometry.ts'
import { buildActivitySeries } from './activity-series.ts'
import { ActivityCharts, CyclingCharts } from './activity-charts.tsx'
import { IntervalPanel } from './interval-panel.tsx'
import type { ExportableIntervals } from './activity-intervals.ts'

import { averageSpeedKmh, importedSport, sportNames, type EnduranceSport, type Sport } from './sports.ts'
import { defaultCharacter } from './character.ts'
import { SportSelector } from './sport-selector.tsx'

type ImportState =
  | { status: 'idle'; message: string }
  | { status: 'processing'; message: string }
  | { status: 'success'; message: string; activity: NormalizedActivity }
  | { status: 'error'; message: string }

export function formatActivityDuration(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return 'Não disponível'
  const rounded = Math.round(value)
  const hours = Math.floor(rounded / 3600)
  const minutes = Math.floor((rounded % 3600) / 60)
  const seconds = rounded % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatImportedPace(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return 'Não disponível'
  const rounded = Math.round(value)
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')} min/km`
}

function formatDistance(value: number | null): string {
  return value === null ? 'Não disponível' : `${(value / 1_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`
}

function formatElevation(value: number | null): string {
  return value === null ? 'Não disponível' : `${Math.round(value)} m`
}

function elevationDetail(metric: ActivityMetric, activity: NormalizedActivity): string {
  if (metric.source === 'fit-session') return 'Resumo da sessão FIT, já normalizado em metros pelo parser.'
  if (metric.source === 'fit-laps') return 'Soma das voltas FIT com cobertura integral validada.'
  if (activity.source.format === 'tcx' && activity.source.availableFields.includes('altitude')) return 'O TCX contém altitude, mas não um resumo explícito confiável.'
  return 'O arquivo não fornece um resumo confiável para esta métrica.'
}

function formatDate(value: string | null): string {
  if (!value) return 'Não disponível'
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function formatCycling(value: number | null | undefined, unit = 'km/h'): string {
  return value == null ? 'Não disponível' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${unit}`
}

function metricValue(metric: ActivityMetric, formatter: (value: number | null) => string): string {
  return formatter(metric.value)
}

function MetricCard({ label, value, detail, warning = false }: { label: string; value: string; detail?: string; warning?: boolean }) {
  return <div className={`analysis-metric${warning ? ' analysis-metric-warning' : ''}`}>
    <span>{label}</span>
    <strong>{value}</strong>
    {detail && <small>{detail}</small>}
  </div>
}

function EmptyImporter({ inputRef, state, onFile }: {
  inputRef: React.RefObject<HTMLInputElement | null>
  state: Extract<ImportState, { status: 'idle' | 'processing' | 'error' }>
  onFile: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  const processing = state.status === 'processing'
  return <section className="panel activity-import-panel" aria-labelledby="activity-import-title">
    <div className="activity-import-copy">
      <span className="eyebrow"><FileUp size={17} aria-hidden="true" /> Importação local</span>
      <h2 id="activity-import-title">Selecione sua atividade</h2>
      <p>Use um arquivo FIT ou TCX exportado pelo seu relógio ou aplicativo. O RUNLAB mostra somente dados encontrados ou cálculos identificados.</p>
    </div>
    <label className={`activity-dropzone${processing ? ' activity-dropzone-processing' : ''}`}>
      {processing ? <LoaderCircle className="spin" size={34} aria-hidden="true" /> : <FileUp size={34} aria-hidden="true" />}
      <strong>{processing ? 'Lendo e validando a atividade…' : 'Escolher arquivo FIT ou TCX'}</strong>
      <span>{processing ? 'O processamento acontece neste dispositivo. Não feche esta página.' : `Um arquivo por vez · até ${MAX_ACTIVITY_FILE_BYTES / 1024 / 1024} MB`}</span>
      <input ref={inputRef} accept=".fit,.tcx,application/vnd.ant.fit,application/xml,text/xml" disabled={processing} onChange={onFile} type="file" />
    </label>
    <p className={`activity-import-feedback activity-import-feedback-${state.status}`} role="status" aria-live="polite">
      {state.status === 'error' && <AlertTriangle size={17} aria-hidden="true" />}{state.message}
    </p>
  </section>
}

function ActivitySummary({ activity, sport, onChoose, onClear, onReplace, onCreate }: { activity: NormalizedActivity; sport: EnduranceSport | null; onChoose: (sport: EnduranceSport) => void; onClear: () => void; onReplace: () => void; onCreate: (totals?: ExportableIntervals) => void }) {
  const { user } = useAccount()
  const cycling = sport === 'cycling'
  const series = useMemo(() => buildActivitySeries(activity, cycling), [activity, cycling])
  const route = useMemo(() => {
    if (!cycling) return null
    const imported = extractActivityRoute(activity)
    return imported ? createRouteDrawing(imported) : null
  }, [activity, cycling])
  const metrics = activity.metrics
  const transferable = sport !== null && canTransferActivityToStudio(activity)
  const durationMetric = metrics.timerSeconds.value !== null ? metrics.timerSeconds : metrics.elapsedSeconds
  const durationLabel = metrics.timerSeconds.value !== null ? 'Tempo de cronômetro' : 'Tempo decorrido'
  return <div className="activity-results">
    <section className="panel activity-result-heading">
      <div><span className="eyebrow"><CheckCircle2 size={17} aria-hidden="true" /> Importação concluída</span><h2>{activity.source.fileName}</h2><p>Dados processados localmente. Nenhuma coordenada ou informação da atividade foi enviada.</p></div>
      <div className="activity-result-actions">
        <button className="button primary activity-create-sticker" disabled={!transferable} onClick={() => onCreate()} type="button"><Sparkles size={16} aria-hidden="true" />{cycling ? 'Criar figurinha deste pedal' : 'Criar figurinha desta corrida'}</button>
        <button className="button primary" onClick={onReplace} type="button"><RotateCcw size={16} aria-hidden="true" />Importar outra</button>
        <button className="button danger-button" onClick={onClear} type="button"><Trash2 size={16} aria-hidden="true" />Limpar atividade</button>
      </div>
      {!sport && <label className="field">Modalidade do arquivo{activity.sport ? ` (${activity.sport})` : ''}
        <select value="" onChange={event => onChoose(event.target.value as EnduranceSport)}>
          <option value="" disabled>Escolher modalidade</option><option value="running">Corrida</option><option value="cycling">Ciclismo</option>
        </select>
        <span className="field-help">O arquivo não identifica corrida ou ciclismo com clareza. Para musculação, cadastre os exercícios manualmente.</span>
      </label>}
      {sport && !transferable && <p className="activity-transfer-help">A figurinha exige distância e duração válidas nesta atividade.</p>}
      {user && transferable && <SaveActivity activity={activityForHistory(adaptActivityToStudio({ ...activity, sport }, createDefaultEditorState()))} />}
    </section>

    <section className="panel content-panel" aria-labelledby="activity-summary-title">
      <div className="section-heading"><div><span className="eyebrow">Resumo da atividade</span><h2 id="activity-summary-title">Métricas principais</h2></div><Activity aria-hidden="true" /></div>
      <div className="activity-metric-grid">
        <MetricCard label="Data e horário" value={formatDate(activity.startedAt)} />
        <MetricCard label="Modalidade" value={sport ? sportNames[sport] : 'Aguardando seleção'} />
        <MetricCard label="Distância" value={metricValue(metrics.distanceMeters, formatDistance)} warning={metrics.distanceMeters.status === 'inconsistent'} />
        <MetricCard label={durationLabel} value={metricValue(durationMetric, formatActivityDuration)} detail={durationMetric.note} />
        {cycling && <MetricCard label={`Velocidade média · ${durationLabel.toLowerCase()}`} value={formatCycling(averageSpeedKmh(metrics.distanceMeters.value, durationMetric.value))} warning={metrics.distanceMeters.status === 'inconsistent'} />}
        {sport === 'running' && <MetricCard label={`Pace médio${activity.paceTimeBasis === 'timer' ? ' · cronômetro' : activity.paceTimeBasis === 'elapsed' ? ' · decorrido' : ''}`} value={metricValue(metrics.paceSecondsPerKilometer, formatImportedPace)} detail={metrics.paceSecondsPerKilometer.note} warning={metrics.paceSecondsPerKilometer.status === 'inconsistent'} />}
      </div>
    </section>

    <section className="panel content-panel" aria-labelledby="additional-metrics-title">
      <div className="section-heading"><div><span className="eyebrow">Métricas adicionais</span><h2 id="additional-metrics-title">Dados disponíveis</h2></div><HeartPulse aria-hidden="true" /></div>
      <div className="activity-metric-grid activity-metric-grid-small">
        <MetricCard label="FC média" value={metrics.averageHeartRateBpm.value === null ? 'Dados de frequência cardíaca não disponíveis' : `${Math.round(metrics.averageHeartRateBpm.value)} bpm`} />
        <MetricCard label="FC máxima" value={metrics.maximumHeartRateBpm.value === null ? 'Dados de frequência cardíaca não disponíveis' : `${Math.round(metrics.maximumHeartRateBpm.value)} bpm`} />
        <MetricCard label="Tempo decorrido" value={metricValue(metrics.elapsedSeconds, formatActivityDuration)} />
        <MetricCard label="Tempo de cronômetro" value={metricValue(metrics.timerSeconds, formatActivityDuration)} />
        <MetricCard label="Tempo em movimento" value={metricValue(metrics.movingSeconds, formatActivityDuration)} detail={metrics.movingSeconds.value === null ? 'Não é estimado nem copiado do cronômetro sem uma métrica independente.' : 'Métrica explicitamente informada pelo arquivo.'} />
        <MetricCard label="Subida acumulada" value={metricValue(metrics.ascentMeters, formatElevation)} detail={elevationDetail(metrics.ascentMeters, activity)} />
        <MetricCard label="Descida acumulada" value={metricValue(metrics.descentMeters, formatElevation)} detail={elevationDetail(metrics.descentMeters, activity)} />
        {cycling && <>
          <MetricCard label="Velocidade máxima registrada" value={formatCycling(activity.cycling?.maximumSpeedKmh)} />
          <MetricCard label="Cadência média" value={formatCycling(activity.cycling?.cadence, 'rpm')} />
          <MetricCard label="Potência média" value={formatCycling(activity.cycling?.power, 'W')} />
        </>}
      </div>
    </section>

    {sport === 'running' && <>
      <ActivityCharts series={series} totalMeters={metrics.distanceMeters.value} />
      <IntervalPanel activity={activity} series={series} onCreate={onCreate} />
    </>}
    {cycling && <>
      <CyclingCharts series={series} />
      <section className="panel content-panel"><h2>Trajeto GPS</h2>{route?.paths.length
        ? <svg className="activity-route-chart" viewBox="0 0 250 180" role="img" aria-label="Percurso registrado no arquivo">
          {route.paths.map((path, index) => <path key={index} d={path} fill="none" stroke="currentColor" strokeWidth="2" />)}
        </svg> : <p>Trajeto não disponível.</p>}</section>
    </>}

    <section className="panel content-panel" aria-labelledby="activity-origin-title">
      <div className="section-heading"><div><span className="eyebrow">Origem e qualidade</span><h2 id="activity-origin-title">Informações do arquivo</h2></div><FileCheck2 aria-hidden="true" /></div>
      <dl className="activity-origin-list">
        <div><dt>Formato</dt><dd>{activity.source.format.toUpperCase()}</dd></div>
        <div><dt>Amostras temporais</dt><dd>{activity.samples.length.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Voltas originais</dt><dd>{activity.laps.length.toLocaleString('pt-BR')}</dd></div>
      </dl>
      <h3>Campos encontrados</h3>
      {activity.source.availableFields.length
        ? <ul className="activity-field-list">{activity.source.availableFields.map((field) => <li key={field}>{field}</li>)}</ul>
        : <p className="muted">Nenhum campo opcional reconhecido.</p>}
      <h3>Limitações e avisos</h3>
      {activity.warnings.length
        ? <ul className="activity-warning-list">{activity.warnings.map((warning) => <li key={warning}><AlertTriangle size={16} aria-hidden="true" />{warning}</li>)}</ul>
        : <p className="activity-no-warning"><CheckCircle2 size={16} aria-hidden="true" />Nenhuma inconsistência detectada pelos validadores desta etapa.</p>}
    </section>
  </div>
}

export function Analyses() {
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const studioSession = useStudioSession()
  const [state, setState] = useState<ImportState>({ status: 'idle', message: 'O arquivo permanece somente na memória desta aba.' })

  const [sport, setSport] = useState<Sport>('running')
  const [override, setOverride] = useState<EnduranceSport | null>(null)
  const activeSport = state.status === 'success' ? override ?? importedSport(state.activity.sport) : null

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setOverride(null)
    setState({ status: 'processing', message: `Processando ${file.name} localmente…` })
    try {
      const activity = await importActivityFile(file)
      setSport(current => importedSport(activity.sport) ?? current)
      setState({ status: 'success', message: 'Atividade importada.', activity })
    } catch (error) {
      const message = error instanceof ActivityImportError || error instanceof Error ? error.message : 'Não foi possível importar este arquivo.'
      setState({ status: 'error', message })
    }
  }

  function clearActivity() {
    setState({ status: 'idle', message: 'Atividade removida da memória. Você pode importar outro arquivo.' })
  }

  function createSticker(activity: NormalizedActivity, intervals?: ExportableIntervals) {
    if (!activeSport || (!intervals && !canTransferActivityToStudio(activity))) return
    let hasStoredDraft = false
    try {
      hasStoredDraft = window.localStorage.getItem(DRAFT_STORAGE_KEY) !== null
    } catch {
      // A ausência de acesso ao armazenamento não impede o fluxo temporário.
    }
    const hasCurrentEdition = studioSession.editorState !== null && isMeaningfullyEdited(studioSession.editorState)
    if ((hasStoredDraft || hasCurrentEdition) && !window.confirm('Já existe uma edição ou rascunho no Estúdio. Utilizar a atividade importada e substituir os dados atuais? O rascunho salvo não será excluído.')) return

    const base = studioSession.editorState ?? createDefaultEditorState()
    studioSession.setEditorState(adaptActivityToStudio({ ...activity, sport: activeSport }, base, intervals))
    studioSession.setRoute(intervals ? null : extractActivityRoute(activity))
    markImportedSession()
    navigate('/estudio')
  }

  function newSportEdition() {
    const existing = studioSession.editorState
    if (existing && isMeaningfullyEdited(existing) && !window.confirm('Iniciar outra atividade no Estúdio? Um rascunho salvo será mantido.')) return
    studioSession.setEditorState({ ...createEmptyEditorState(), sport,
      character: { ...defaultCharacter, kind: sport === 'strength' ? 'lift' : 'bike', y: sport === 'strength' ? .46 : defaultCharacter.y },
    })
    studioSession.setRoute(null)
    clearImportedSessionMark()
    navigate('/estudio')
  }

  return <>
    <div className="page-heading analysis-page-heading">
      <span className="eyebrow"><Route size={17} aria-hidden="true" /> Análises RUNLAB</span>
      <h1>{sport === 'running' ? 'Análise de Corridas' : sport === 'cycling' ? 'Análise de Ciclismo' : 'Treinos de Musculação'}</h1>
      <SportSelector sport={sport} onChange={next => {
        if (next === sport || state.status === 'processing') return
        if (state.status === 'success' && !window.confirm('Trocar de modalidade e fechar a atividade importada?')) return
        if (state.status === 'success') clearActivity()
        setSport(next)
      }} />
      {sport === 'strength' ? <p>Cadastre exercícios, séries e cargas no Estúdio.</p> : <p>Importe FIT ou TCX para conferir métricas e gráficos da atividade.</p>}
      {sport !== 'running' && <button className="button" type="button" onClick={newSportEdition}>{sport === 'cycling' ? 'Registrar pedal manualmente' : 'Registrar treino de musculação'}</button>}
      {sport === 'running' && <Link className="button" to="/estudio">Abrir Estúdio</Link>}
    </div>
    <section className="analysis-privacy panel"><LockKeyhole aria-hidden="true" /><div><h2>Privado por padrão, sem cadastro</h2><p>O arquivo é processado neste navegador, não é enviado para APIs e não é salvo em servidor. Rotas GPS podem revelar locais sensíveis.</p></div><Timer aria-hidden="true" /></section>
    {state.status === 'success'
      ? <ActivitySummary activity={state.activity} sport={activeSport} onChoose={chosen => { setOverride(chosen); setSport(chosen) }} onClear={clearActivity} onCreate={totals => createSticker(state.activity, totals)} onReplace={() => inputRef.current?.click()} />
      : sport !== 'strength' && <EmptyImporter inputRef={inputRef} state={state} onFile={handleFile} />}
    {state.status === 'success' && <input ref={inputRef} accept=".fit,.tcx,application/vnd.ant.fit,application/xml,text/xml" aria-label="Escolher outra atividade" className="sr-only" onChange={handleFile} type="file" />}
  </>
}
