import { useAccount } from './account.tsx'
import { SaveActivity } from './history.tsx'
import { activityForHistory } from './activity-history-data.ts'
import { CloudModelLibrary } from './cloud-model-library.tsx'
import { averageSpeedKmh, emptyWorkout, sportNames, summarizeWorkout, type Sport } from './sports.ts'
import { StrengthEditor } from './strength-editor.tsx'
import { SportSelector } from './sport-selector.tsx'
import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Calculator, CheckCircle2, ChevronDown, Crosshair, Download, ImageOff, ImagePlus, LoaderCircle, Redo2, RotateCcw, ScanLine, Share2, ShieldCheck, Trash2, Undo2 } from 'lucide-react'
import { enableManualMetricEditing, restoreImportedMetrics } from './activity-to-studio'
import { templates } from './demo'
import { downloadExport, exportFormatDetails, exportFormats, renderExport } from './export-engine'
import { Sticker, type StickerPhoto } from './preview'
import type { StickerData, StickerMetric } from './sticker-data'
import {
  calculatePhotoPlacement,
  defaultPhotoAdjustments,
  loadPhotoAsset,
  normalizePhotoAdjustments,
  photoPlacementStyle,
  releasePhotoAsset,
  type PhotoAdjustments,
  type PhotoAsset,
} from './photo'
import { calculateAveragePace, formatDistance, formatPace, parseDistanceKm, parseDurationSeconds } from './pace'
import {
  accentColors,
  compatibleTextColors,
  createDefaultEditorState,
  createEmptyEditorState,
  createEditorHistory,
  DRAFT_STORAGE_KEY,
  editorHistoryReducer,
  formatActivityDate,
  metricIsVisible,
  parseDraft,
  resetTemplateColors,
  restoreDefaultAppearance,
  selectTemplate,
  serializeDraft,
  setMetricVisibility,
  textColors,
  type ActivityData,
  type EditorState,
  type MetricKey,
  type StickerLayout,
  type TextColor,
} from './studio-config'
import { clearImportedSessionMark, importedSessionWasLost, useStudioSession } from './studio-session'
import { createRouteDrawing } from './route-geometry'
import { characterForSticker, characterNames, defaultCharacter, type CharacterKind } from './character.ts'
import { renderVideo, videoMimeType } from './video-export.ts'
import { ModelLibrary } from './model-library.tsx'
import { applyModelStyle } from './studio-models.ts'
import { applyReadyModel, readyModels } from './ready-models.ts'
import { ReadyLibrary } from './ready-library.tsx'
import { layoutShots, shotStyleDefaults, type ShotStyle } from './interval-art.ts'

const metricLabels: Record<MetricKey, string> = {
  distance: 'Distância',
  duration: 'Tempo',
  pace: 'Pace médio',
  heartRate: 'Frequência cardíaca',
  elevation: 'Elevação',
  speed: 'Velocidade média',
  exercises: 'Exercícios',
  sets: 'Séries',
}

const layoutOptions: { value: StickerLayout; label: string; description: string }[] = [
  { value: 'centered', label: 'Centralizada', description: 'Métricas agrupadas no centro.' },
  { value: 'left', label: 'À esquerda', description: 'Leitura editorial e alinhada.' },
  { value: 'featured', label: 'Métrica em destaque', description: 'Distância com maior hierarquia.' },
]

type DraftStartup = { pending: EditorState | null; hasStored: boolean; message: string }
type ExportStatus = { state: 'idle' | 'processing' | 'success' | 'error'; message: string; video?: boolean }
type PhotoStatus = { state: 'idle' | 'processing' | 'success' | 'error'; message: string }

function loadDraftStartup(): DraftStartup {
  try {
    const stored = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!stored) return { pending: null, hasStored: false, message: '' }

    const parsed = parseDraft(stored)
    return parsed.ok
      ? { pending: parsed.state, hasStored: true, message: '' }
      : { pending: null, hasStored: true, message: `${parsed.reason} O Estúdio foi aberto com os valores padrão.` }
  } catch {
    return { pending: null, hasStored: false, message: 'O armazenamento local não está disponível neste navegador.' }
  }
}

function Group({ title, children, open = false, onToggle }: {
  title: string; children: ReactNode; open?: boolean; onToggle?: (expanded: boolean) => void
}) {
  return <details className="panel" open={open} onToggle={event => onToggle?.(event.currentTarget.open)}>
    <summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="group-body">{children}</div>
  </details>
}

export function Studio() {
  const { user } = useAccount()
  const { editorState: sessionEditorState, setEditorState: setSessionEditorState, route: sessionRoute, setRoute: setSessionRoute } = useStudioSession()
  const [lostImportedSession] = useState(() => sessionEditorState === null && importedSessionWasLost())
  const [initialEditorState] = useState(() => sessionEditorState ?? (lostImportedSession ? createEmptyEditorState() : createDefaultEditorState()))
  const [draftStartup] = useState(loadDraftStartup)
  const [history, dispatchHistory] = useReducer(editorHistoryReducer, initialEditorState, createEditorHistory)
  const [saveEnabled, setSaveEnabled] = useState(false)
  const [pendingDraft, setPendingDraft] = useState<EditorState | null>(draftStartup.pending)
  const [hasStoredDraft, setHasStoredDraft] = useState(draftStartup.hasStored)
  const [statusMessage, setStatusMessage] = useState(lostImportedSession
    ? 'A atividade importada era temporária e não pôde ser recuperada após a atualização. Importe o arquivo novamente em Análises ou recupere um rascunho salvo com sua autorização.'
    : draftStartup.message)
  const [visibilityMessage, setVisibilityMessage] = useState('')
  const [shotPage, setShotPage] = useState(0)
  const [readyExpanded, setReadyExpanded] = useState(false)
  const [exportStatus, setExportStatus] = useState<ExportStatus>({ state: 'idle', message: '' })
  const videoAbort = useRef<AbortController | null>(null)
  const [supportsVideo] = useState(() => Boolean(videoMimeType()))
  const [photoAsset, setPhotoAsset] = useState<PhotoAsset | null>(null)
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>({ state: 'idle', message: '' })
  const [photoDragging, setPhotoDragging] = useState(false)
  const dragState = useRef<{ pointerId: number; x: number; y: number; focalX: number; focalY: number } | null>(null)
  const dragFrame = useRef<number | null>(null)
  const pendingFocus = useRef<{ focalX: number; focalY: number } | null>(null)
  const { activity, appearance, routeAppearance, character } = history.present
  const sport = history.present.sport ?? 'running'
  const workout = history.present.workout ?? emptyWorkout
  const strength = sport === 'strength'
  const cycling = sport === 'cycling'
  const positionedCharacter = characterForSticker(character, Boolean(appearance.preset), strength, history.present.characterPositionExplicit)
  const workoutSummary = useMemo(() => summarizeWorkout(workout), [workout])
  const fallbackTitle = strength ? 'Seu treino' : cycling ? 'Seu pedal' : 'Sua corrida'
  const photoAdjustments = history.present.photoPreferences ?? defaultPhotoAdjustments
  const exportFormat = history.present.preferredFormat ?? 'story'
  const importedProvenance = history.present.provenance.kind === 'imported' ? history.present.provenance : null
  const isIntervals = importedProvenance?.reference.intervalRepetitions !== undefined
  const hasIntervalCorrections = importedProvenance?.reference.manuallyCorrectedIntervals === true
  const importedMetricsLocked = Boolean(importedProvenance && !importedProvenance.edited)
  useEffect(() => () => videoAbort.current?.abort(), [])

  useEffect(() => {
    setSessionEditorState(history.present)
  }, [history.present, setSessionEditorState])

  useEffect(() => {
    if (!saveEnabled) return

    const timeout = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraft(history.present))
        setHasStoredDraft(true)
        setStatusMessage('Rascunho salvo somente neste navegador e dispositivo.')
      } catch {
        setSaveEnabled(false)
        setStatusMessage('Não foi possível salvar o rascunho neste navegador.')
      }
    }, 300)

    return () => window.clearTimeout(timeout)
  }, [history.present, saveEnabled])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)) return
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return

      event.preventDefault()
      if (event.shiftKey) dispatchHistory({ type: 'redo' })
      else dispatchHistory({ type: 'undo' })
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => () => releasePhotoAsset(photoAsset), [photoAsset])

  useEffect(() => () => {
    if (dragFrame.current !== null) window.cancelAnimationFrame(dragFrame.current)
  }, [])

  const parsedDistance = parseDistanceKm(activity.distance)
  const parsedDuration = parseDurationSeconds(activity.duration)
  const calculation = calculateAveragePace(activity.distance, activity.duration)
  const paceSeconds = importedMetricsLocked ? importedProvenance!.reference.paceSecondsPerKilometer : calculation.ok ? calculation.paceSeconds : null
  const pace = paceSeconds === null ? '—' : formatPace(Math.round(paceSeconds))
  const heartRate = activity.heartRate.trim()
  const elevation = activity.elevation.trim()
  const heartRateValid = heartRate === '' || (/^\d+$/.test(heartRate) && Number(heartRate) > 0 && Number(heartRate) <= 250)
  const elevationValid = elevation === '' || (/^\d+(?:[.,]\d+)?$/.test(elevation) && Number.isFinite(Number(elevation.replace(',', '.'))))
  const validForExport = strength ? workoutSummary.valid && (!activity.duration.trim() || parsedDuration !== null)
    : calculation.ok && heartRateValid && elevationValid
  const speed = averageSpeedKmh(importedMetricsLocked ? importedProvenance!.reference.distanceMeters : parsedDistance === null ? null : parsedDistance * 1000,
    importedMetricsLocked ? importedProvenance!.reference.durationSeconds : parsedDuration)
  const speedText = speed?.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) ?? '—'
  const routeDrawing = useMemo(
    () => sessionRoute ? createRouteDrawing(sessionRoute, routeAppearance.privacyTrimMeters) : null,
    [sessionRoute, routeAppearance.privacyTrimMeters],
  )

  const availableMetrics: MetricKey[] = strength
    ? ['exercises', 'sets', ...(parsedDuration ? ['duration' as const] : [])]
    : ['distance', 'duration', cycling ? 'speed' : 'pace']
  if (heartRate && heartRateValid) availableMetrics.push('heartRate')
  if (elevation && elevationValid) availableMetrics.push('elevation')
  const shots = importedProvenance?.reference.intervalShots
  const shotLayout = layoutShots(shots ?? [], shotPage)
  const shotStyle = appearance.shots ?? shotStyleDefaults

  const durationStickerLabel = hasIntervalCorrections ? 'Tempo dos tiros' : importedProvenance?.reference.durationBasis === 'timer'
    ? 'Tempo de cronômetro'
    : importedProvenance?.reference.durationBasis === 'elapsed'
      ? 'Tempo decorrido'
      : 'Tempo'
  const allMetrics: StickerMetric[] = strength ? [
    { key: 'exercises', label: 'Exercícios', value: String(workoutSummary.exercises), unit: '' },
    { key: 'sets', label: 'Séries', value: String(workoutSummary.sets), unit: '' },
    ...(parsedDuration ? [{ key: 'duration' as const, label: 'Duração', value: activity.duration.trim(), unit: '' }] : []),
  ] : [
    { key: 'distance', label: importedMetricsLocked && importedProvenance?.reference.estimatedIntervalDistance ? 'Distância est. dos tiros' : isIntervals ? 'Distância dos tiros' : 'Distância', value: parsedDistance === null ? '—' : formatDistance(parsedDistance), unit: 'km' },
    { key: 'duration', label: durationStickerLabel, value: parsedDuration === null ? '—' : activity.duration.trim(), unit: '' },
    cycling ? { key: 'speed', label: 'Velocidade média', value: speedText, unit: 'km/h' } : { key: 'pace', label: 'Ritmo médio', value: pace, unit: 'min/km' },
    ...(heartRate && heartRateValid ? [{ key: 'heartRate' as const, label: 'FC média', value: heartRate, unit: 'bpm' }] : []),
    ...(elevation && elevationValid ? [{ key: 'elevation' as const, label: importedProvenance ? 'Subida acumulada' : 'Elevação', value: elevation.replace('.', ','), unit: 'm' }] : []),
  ]

  const stickerData: StickerData = {
    shots,
    shotPage,
    character,
    characterPositionExplicit: history.present.characterPositionExplicit,
    title: activity.title.trim() || fallbackTitle,
    ...(strength ? { muscleGroups: workoutSummary.groups } : {}),
    date: formatActivityDate(activity.date),
    metrics: allMetrics.filter((metric) => metricIsVisible(appearance, metric.key) && (!appearance.preset || metric.value !== '—')),
    ...(importedProvenance
      ? { route: sessionRoute && routeDrawing ? { drawing: routeDrawing, appearance: routeAppearance } : null }
      : {}),
  }

  const exportDimensions = exportFormatDetails[exportFormat]
  const previewPhoto: StickerPhoto | undefined = photoAsset && exportFormat !== 'transparent'
    ? {
        url: photoAsset.url,
        placement: photoPlacementStyle(
          calculatePhotoPlacement(
            photoAsset.width,
            photoAsset.height,
            exportDimensions.width,
            exportDimensions.height,
            photoAdjustments,
          ),
          exportDimensions.width,
          exportDimensions.height,
        ),
        darkness: photoAdjustments.darkness,
        gradient: photoAdjustments.gradient,
      }
    : undefined

  function changeSport(nextSport: Sport) {
    if (nextSport === sport) return
    if (!window.confirm('Iniciar uma edição em ' + sportNames[nextSport].toLowerCase() + '? Você pode recuperar a edição anterior com Desfazer.')) return
    const defaults = createEmptyEditorState()
    dispatchHistory({ type: 'update', next: { ...defaults, sport: nextSport,
      ...(nextSport === 'running' ? {} : { character: { ...defaultCharacter, kind: nextSport === 'cycling' ? 'bike' : 'lift', y: nextSport === 'strength' ? .46 : defaultCharacter.y } }),
    } })
  }

  function updateActivity(field: keyof ActivityData, value: string) {
    dispatchHistory({
      type: 'update',
      group: `activity.${field}`,
      next: { ...history.present, activity: { ...activity, [field]: value } },
    })
  }

  function endTyping() {
    dispatchHistory({ type: 'end-group' })
  }

  function updateAppearance(nextAppearance: typeof appearance) {
    dispatchHistory({ type: 'update', next: { ...history.present, appearance: nextAppearance } })
  }

  function updateRouteAppearance(next: typeof routeAppearance) {
    dispatchHistory({ type: 'update', next: { ...history.present, routeAppearance: next } })
  }

  function updateVisibility(metric: MetricKey, visible: boolean) {
    const result = setMetricVisibility(appearance, metric, visible, availableMetrics)
    setVisibilityMessage(result.blocked ? 'Mantenha pelo menos uma métrica visível na figurinha.' : '')
    if (!result.blocked) updateAppearance(result.appearance)
  }

  function undo() {
    if (history.past.length === 0) return
    dispatchHistory({ type: 'undo' })
    setStatusMessage('Alteração desfeita.')
  }

  function redo() {
    if (history.future.length === 0) return
    dispatchHistory({ type: 'redo' })
    setStatusMessage('Alteração refeita.')
  }

  function recoverDraft() {
    if (!pendingDraft) return
    dispatchHistory({ type: 'update', next: pendingDraft })
    setSessionRoute(null)
    setPendingDraft(null)
    if (pendingDraft.provenance.kind === 'manual') clearImportedSessionMark()
    setStatusMessage('Rascunho recuperado. O pace foi recalculado a partir da distância e do tempo.')
  }

  function keepCurrentEdition() {
    setPendingDraft(null)
    setStatusMessage(importedProvenance ? 'Corrida importada mantida. O rascunho salvo não foi alterado.' : 'Edição atual mantida. O rascunho salvo não foi alterado.')
  }

  function startNewEdition() {
    if (!window.confirm('Iniciar uma nova figurinha e descartar os dados atuais do editor?')) return
    dispatchHistory({ type: 'update', next: createDefaultEditorState() })
    setSessionRoute(null)
    setPhotoAsset(null)
    setPhotoStatus({ state: 'idle', message: '' })
    setPendingDraft(null)
    clearImportedSessionMark()
    setStatusMessage('Nova figurinha iniciada. O rascunho salvo não foi excluído.')
  }

  function unlockImportedMetrics() {
    if (!importedProvenance || !window.confirm('Editar manualmente as métricas importadas? Os valores originais continuarão preservados e a edição será identificada como manual.')) return
    dispatchHistory({ type: 'update', next: enableManualMetricEditing(history.present) })
    setStatusMessage('Edição manual das métricas ativada. A referência original do arquivo foi preservada.')
  }

  function restoreOriginalImportedMetrics() {
    dispatchHistory({ type: 'update', next: restoreImportedMetrics(history.present) })
    setStatusMessage('Métricas originais da atividade importada restauradas.')
  }

  async function selectPhoto(file: File | undefined) {
    if (!file || photoStatus.state === 'processing') return
    setPhotoStatus({ state: 'processing', message: 'Processando fotografia no seu dispositivo…' })
    try {
      const asset = await loadPhotoAsset(file)
      setPhotoAsset(asset)
      setPhotoStatus({
        state: 'success',
        message: `${asset.name} pronta (${asset.originalWidth} × ${asset.originalHeight} px).`,
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Não foi possível processar esta fotografia.'
      setPhotoStatus({ state: 'error', message: reason })
    }
  }

  function removePhoto() {
    setPhotoAsset(null)
    setPhotoStatus({ state: 'idle', message: 'Fotografia removida. Os dados da corrida foram preservados.' })
  }

  function updatePhotoAdjustments(next: PhotoAdjustments) {
    dispatchHistory({ type: 'update', next: { ...history.present, photoPreferences: normalizePhotoAdjustments(next) } })
  }

  function startPhotoDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!previewPhoto || !event.isPrimary) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragState.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      focalX: photoAdjustments.focalX,
      focalY: photoAdjustments.focalY,
    }
    setPhotoDragging(true)
  }

  function movePhoto(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragState.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const bounds = event.currentTarget.getBoundingClientRect()
    pendingFocus.current = {
      focalX: drag.focalX - (event.clientX - drag.x) / (bounds.width * photoAdjustments.zoom),
      focalY: drag.focalY - (event.clientY - drag.y) / (bounds.height * photoAdjustments.zoom),
    }
    if (dragFrame.current !== null) return
    dragFrame.current = window.requestAnimationFrame(() => {
      const focus = pendingFocus.current
      if (focus) dispatchHistory({ type: 'update', group: 'photo-drag', next: {
        ...history.present, photoPreferences: normalizePhotoAdjustments({ ...photoAdjustments, ...focus }),
      } })
      pendingFocus.current = null
      dragFrame.current = null
    })
  }

  function endPhotoDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragState.current?.pointerId !== event.pointerId) return
    dragState.current = null
    setPhotoDragging(false)
    endTyping()
  }

  function currentPhotoComposition() {
    return photoAsset
      ? { source: photoAsset.source, width: photoAsset.width, height: photoAsset.height, adjustments: photoAdjustments }
      : undefined
  }

  function restoreAppearance() {
    dispatchHistory({ type: 'update', next: restoreDefaultAppearance(history.present) })
    setStatusMessage('A aparência padrão foi restaurada; os dados da corrida foram preservados.')
  }

  function deleteDraft() {
    if (!window.confirm('Excluir o rascunho salvo neste navegador?')) return
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY)
      setHasStoredDraft(false)
      setPendingDraft(null)
      setStatusMessage('Rascunho local excluído.')
    } catch {
      setStatusMessage('Não foi possível excluir o rascunho local.')
    }
  }

  async function exportSticker() {
    if (exportStatus.state === 'processing') return
    if (!validForExport) {
      setExportStatus({ state: 'error', message: 'Corrija os dados inválidos antes de exportar.' })
      return
    }

    if (!confirmRoutePrivacy()) return
    setExportStatus({ state: 'processing', message: 'Gerando PNG em alta qualidade…' })
    try {
      const result = await renderExport(stickerData, appearance, exportFormat, activity.distance, currentPhotoComposition())
      downloadExport(result)
      setExportStatus({
        state: 'success',
        message: `${result.filename} pronto (${result.width} × ${result.height} px).`,
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Falha inesperada ao gerar o arquivo.'
      setExportStatus({ state: 'error', message: `Não foi possível exportar. ${reason}` })
    }
  }

  async function shareSticker() {
    if (exportStatus.state === 'processing') return
    if (!validForExport) {
      setExportStatus({ state: 'error', message: 'Corrija os dados inválidos antes de compartilhar.' })
      return
    }
    if (typeof navigator.share !== 'function') {
      setExportStatus({ state: 'error', message: 'Compartilhamento nativo indisponível neste navegador. Use o botão de download.' })
      return
    }
    if (!confirmRoutePrivacy()) return

    setExportStatus({ state: 'processing', message: 'Preparando imagem para compartilhar…' })
    try {
      const result = await renderExport(stickerData, appearance, exportFormat, activity.distance, currentPhotoComposition())
      const file = new File([result.blob], result.filename, { type: 'image/png' })
      const shareData: ShareData = { files: [file], title: 'RUNLAB Studio', text: 'Minha atividade no RUNLAB Studio' }
      if (typeof navigator.canShare === 'function' && !navigator.canShare(shareData)) {
        setExportStatus({ state: 'error', message: 'Este navegador não compartilha arquivos PNG. Baixe a imagem e adicione-a manualmente.' })
        return
      }
      await navigator.share(shareData)
      setExportStatus({ state: 'success', message: 'Imagem enviada ao menu de compartilhamento do dispositivo.' })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setExportStatus({ state: 'idle', message: 'Compartilhamento cancelado; nenhuma imagem foi enviada.' })
        return
      }
      const reason = error instanceof Error ? error.message : 'Falha inesperada ao compartilhar.'
      setExportStatus({ state: 'error', message: `Não foi possível compartilhar. ${reason} Use o download como alternativa.` })
    }
  }

  async function exportAnimation() {
    if (exportFormat === 'transparent' || exportStatus.state === 'processing' || videoAbort.current) return
    if (!character?.visible || !validForExport || !confirmRoutePrivacy()) return
    const controller = new AbortController()
    videoAbort.current = controller
    setExportStatus({ state: 'processing', video: true, message: 'Preparando o vídeo… Mantenha esta aba visível.' })
    try {
      const result = await renderVideo(stickerData, appearance, exportFormat, activity.distance, currentPhotoComposition(), {
        signal: controller.signal,
        onProgress: ratio => setExportStatus({ state: 'processing', video: true, message: `Gravando MP4 · ${Math.round(ratio * 100)}%` }),
      })
      downloadExport(result)
      setExportStatus({ state: 'success', message: `${result.filename} pronto (${result.width} × ${result.height} px).` })
    } catch (error) {
      const canceled = error instanceof DOMException && error.name === 'AbortError'
      setExportStatus({ state: canceled ? 'idle' : 'error', message: canceled
        ? 'Exportação cancelada.'
        : error instanceof Error ? error.message : 'Não foi possível exportar o MP4.' })
    } finally {
      videoAbort.current = null
    }
  }

  function confirmRoutePrivacy(): boolean {
    if ((appearance.preset && appearance.preset !== 'route') || !sessionRoute || !routeDrawing?.paths.length || !routeAppearance.visible) return true
    const key = 'runlab-studio:gps-privacy-warning-seen'
    try {
      if (window.sessionStorage.getItem(key) === '1') return true
    } catch { /* A confirmação ainda será exibida. */ }
    const accepted = window.confirm('O trajeto GPS pode revelar locais sensíveis, como sua casa ou trabalho. Revise o recorte de privacidade antes de exportar. Deseja continuar?')
    if (accepted) {
      try { window.sessionStorage.setItem(key, '1') } catch { /* Sem persistência, a proteção continua funcional. */ }
    }
    return accepted
  }

  return <>
    <div className="page-heading">
      <span className="eyebrow">RUNLAB Studio</span>
      <h1>Estúdio de figurinhas</h1>
      <p>Edite os dados, escolha um modelo e baixe a composição pronta em PNG.</p>
    </div>
    <div className="studio-layout">
      <aside className="preview-panel panel" aria-label="Prévia da figurinha">
        <div className="preview-heading"><h2><ScanLine size={18} aria-hidden="true" /> Prévia</h2><span>{exportFormatDetails[exportFormat].label}</span></div>
        <div
          aria-label={previewPhoto ? 'Área de enquadramento da fotografia. Arraste para reposicionar.' : undefined}
          className={`preview-stage preview-stage-${exportFormat === 'transparent' ? 'transparent' : 'full'} preview-output-${exportFormat}${previewPhoto ? ' photo-interactive' : ''}${photoDragging ? ' photo-dragging' : ''}`}
          onPointerCancel={endPhotoDrag}
          onPointerDown={startPhotoDrag}
          onPointerMove={movePhoto}
          onPointerUp={endPhotoDrag}
        >
          <Sticker
            characterEditor={exportStatus.state !== 'processing' ? {
              onMove: position => dispatchHistory({ type: 'character-gesture', position }),
              onEnd: endTyping,
            } : undefined}
            appearance={{ ...appearance, mode: exportFormat === 'transparent' ? 'transparent' : 'full' }}
            data={stickerData}
            format={exportFormat}
            photo={previewPhoto}
            showSafeArea={Boolean(previewPhoto)}
            template={appearance.template}
          />
        </div>
        <p aria-live="polite">{appearance.preset ? readyModels[appearance.preset].name : appearance.template} · {exportFormatDetails[exportFormat].description}{photoAsset && exportFormat === 'transparent' ? ' · a foto fica preservada, mas não entra neste PNG' : ''}</p>
        {character?.visible && <p className="field-help">Arraste o personagem ou use dois dedos para redimensioná-lo.</p>}
      </aside>

      <div className="controls" aria-label="Controles do estúdio">
        {pendingDraft && <section className="recovery-panel panel" aria-labelledby="recovery-title">
          <div><span className="eyebrow">Rascunho local</span><h2 id="recovery-title">Continuar de onde você parou?</h2><p>Existe uma edição salva somente neste navegador. Escolha recuperá-la ou manter os dados que estão no editor. Nada será excluído automaticamente.</p></div>
          <div className="recovery-actions">
            <button className="button primary" onClick={recoverDraft} type="button">Recuperar rascunho</button>
            <button className="button" onClick={keepCurrentEdition} type="button">{importedProvenance ? 'Manter corrida importada' : 'Manter edição atual'}</button>
          </div>
        </section>}

        {importedProvenance && <section className={`imported-source-panel panel${importedProvenance.edited ? ' imported-source-edited' : ''}`} aria-label="Origem dos dados da corrida">
          <ShieldCheck size={22} aria-hidden="true" />
          <div>
            <span className="eyebrow">Fonte {importedProvenance.reference.format.toUpperCase()}</span>
            <h2>{isIntervals ? 'Figurinha dos tiros selecionados' : importedProvenance.edited ? 'Métricas em edição manual' : 'Dados importados protegidos'}</h2>
            <p>{importedProvenance.edited
              ? 'A prévia usa os valores editados. A referência original do arquivo continua preservada e pode ser restaurada.'
              : isIntervals ? hasIntervalCorrections
                ? 'Distância, tempo e ritmo incluem as correções manuais feitas em Análises.'
                : 'Distância, tempo decorrido e ritmo correspondem aos trechos selecionados em Análises.'
                : `Distância, ${importedProvenance.reference.durationBasis === 'timer' ? 'tempo de cronômetro' : 'tempo decorrido'}, pace e métricas disponíveis vieram da atividade normalizada.`}</p>
            {(importedProvenance.reference.maximumHeartRateBpm !== null || importedProvenance.reference.descentMeters !== null) && <p className="imported-reference-extra">Referência adicional preservada: {[
              importedProvenance.reference.maximumHeartRateBpm === null ? null : `FC máxima ${Math.round(importedProvenance.reference.maximumHeartRateBpm)} bpm`,
              importedProvenance.reference.descentMeters === null ? null : `descida ${Math.round(importedProvenance.reference.descentMeters)} m`,
            ].filter(Boolean).join(' · ')}.</p>}
          </div>
          {importedProvenance.edited
            ? <button className="button" onClick={restoreOriginalImportedMetrics} type="button"><RotateCcw size={16} aria-hidden="true" />Restaurar dados importados</button>
            : <button className="button" onClick={unlockImportedMetrics} type="button">Editar métricas manualmente</button>}
        </section>}

        <section className="history-toolbar panel" aria-label="Histórico de edição">
          <div className="history-actions">
            <button className="button" disabled={history.past.length === 0} onClick={undo} type="button"><Undo2 size={17} aria-hidden="true" />Desfazer</button>
            <button className="button" disabled={history.future.length === 0} onClick={redo} type="button"><Redo2 size={17} aria-hidden="true" />Refazer</button>
          </div>
          <p><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd> fora dos campos · use <kbd>Shift</kbd> para refazer</p>
        </section>

        <p className="editor-feedback" role="status" aria-live="polite">{statusMessage}</p>

        <Group title="Rascunho e restauração" open>
          <div className="draft-controls">
            <label className="save-toggle">
              <input
                checked={saveEnabled}
                disabled={Boolean(pendingDraft)}
                onChange={(event) => {
                  setSaveEnabled(event.target.checked)
                  setStatusMessage(event.target.checked
                    ? 'Salvamento local ativado.'
                    : 'Salvamento local desativado. Um rascunho existente foi mantido.')
                }}
                type="checkbox"
              />
              <span><strong>Salvar rascunho neste dispositivo</strong><small>Dados e personalização ficam neste navegador. Fotografias não são salvas no rascunho.</small></span>
            </label>
            {pendingDraft && <p className="field-help">Escolha primeiro se deseja recuperar o rascunho encontrado.</p>}
            <div className="draft-actions">
              <button className="button" onClick={restoreAppearance} type="button"><RotateCcw size={16} aria-hidden="true" />Restaurar padrão</button>
              <button className="button" onClick={startNewEdition} type="button">Nova figurinha</button>
              <button className="button danger-button" disabled={!hasStoredDraft} onClick={deleteDraft} type="button"><Trash2 size={16} aria-hidden="true" />Excluir rascunho</button>
            </div>
            <p className="field-help">“Restaurar padrão” preserva os dados da corrida. “Nova figurinha” pede confirmação e reinicia dados e aparência.</p>
          </div>
        </Group>

        <SportSelector sport={sport} onChange={changeSport} />
        <Group title={strength ? 'Dados do treino' : cycling ? 'Dados do pedal' : 'Dados da corrida'} open>
          {strength ? <>
            <div className="field-grid">
              <label className="field">Nome do treino<input maxLength={48} value={activity.title} onBlur={endTyping} onChange={event => updateActivity('title', event.target.value)} /></label>
              <label className="field">Data opcional<input type="date" value={activity.date} onBlur={endTyping} onChange={event => updateActivity('date', event.target.value)} /></label>
              <label className="field">Duração opcional<input inputMode="numeric" placeholder="MM:SS ou H:MM:SS" value={activity.duration}
                aria-invalid={!!activity.duration && parsedDuration === null} onBlur={endTyping} onChange={event => updateActivity('duration', event.target.value)} /></label>
              <label className="save-toggle"><input type="checkbox" checked={appearance.muscleMap !== false} onChange={event => updateAppearance({ ...appearance, muscleMap: event.target.checked })} />Exibir ilustração muscular</label>
            </div>
            <StrengthEditor workout={workout} onChange={next => dispatchHistory({ type: 'update', next: { ...history.present, workout: next } })} />
          </> : <>
          <div className="field-grid">
            <label className="field">
              Distância (km)
              <input
                aria-describedby={calculation.ok || !calculation.distanceError ? undefined : 'distance-error'}
                aria-invalid={!calculation.ok && Boolean(calculation.distanceError)}
                disabled={importedMetricsLocked}
                inputMode="decimal"
                onBlur={endTyping}
                onChange={(event) => updateActivity('distance', event.target.value)}
                placeholder="Ex.: 10 ou 2,5"
                value={activity.distance}
              />
              {!calculation.ok && calculation.distanceError && <span className="field-error" id="distance-error">{calculation.distanceError}</span>}
            </label>
            <label className="field">
              {durationStickerLabel}
              <input
                aria-describedby={!calculation.ok && calculation.durationError ? 'duration-error duration-help' : 'duration-help'}
                aria-invalid={!calculation.ok && Boolean(calculation.durationError)}
                inputMode="numeric"
                disabled={importedMetricsLocked}
                onBlur={endTyping}
                onChange={(event) => updateActivity('duration', event.target.value)}
                placeholder="Ex.: 54:40 ou 1:00:00"
                value={activity.duration}
              />
              <span className="field-help" id="duration-help">Formatos aceitos: MM:SS ou H:MM:SS.</span>
              {!calculation.ok && calculation.durationError && <span className="field-error" id="duration-error">{calculation.durationError}</span>}
            </label>
            <div className="field pace-field">
              <span>{cycling ? 'Velocidade média (km/h)' : 'Ritmo médio (min/km)'}</span>
              <span className="calculated-value"><Calculator size={16} aria-hidden="true" />{cycling ? speedText : pace}</span>
              <span className="field-help">{importedMetricsLocked ? hasIntervalCorrections
                ? 'Inclui as correções de distância e tempo feitas em Análises.'
                : `Preservado da atividade, com base no ${importedProvenance!.reference.durationBasis === 'timer' ? 'tempo de cronômetro' : 'tempo decorrido'}.` : 'Calculado automaticamente.'}</span>
            </div>
            <label className="field">
              Frequência cardíaca opcional (bpm)
              <input
                aria-describedby={!heartRateValid ? 'heart-rate-error' : undefined}
                aria-invalid={!heartRateValid}
                inputMode="numeric"
                disabled={importedMetricsLocked}
                onBlur={endTyping}
                onChange={(event) => updateActivity('heartRate', event.target.value)}
                placeholder="Ex.: 158"
                value={activity.heartRate}
              />
              {!heartRateValid && <span className="field-error" id="heart-rate-error">Informe um valor entre 1 e 250 bpm ou deixe em branco.</span>}
            </label>
            <label className="field">
              {importedProvenance ? 'Subida acumulada (m)' : 'Elevação opcional (m)'}
              <input
                aria-describedby={!elevationValid ? 'elevation-error' : undefined}
                aria-invalid={!elevationValid}
                inputMode="decimal"
                disabled={importedMetricsLocked}
                onBlur={endTyping}
                onChange={(event) => updateActivity('elevation', event.target.value)}
                placeholder="Ex.: 84"
                value={activity.elevation}
              />
              {!elevationValid && <span className="field-error" id="elevation-error">Informe zero ou um número positivo, ou deixe em branco.</span>}
            </label>
            <label className="field">
              Data opcional
              <input disabled={importedMetricsLocked} onBlur={endTyping} onChange={(event) => updateActivity('date', event.target.value)} type="date" value={activity.date} />
            </label>
            <label className="field field-wide">
              Título da atividade
              <input
                aria-describedby="title-help"
                maxLength={48}
                onBlur={endTyping}
                onChange={(event) => updateActivity('title', event.target.value)}
                placeholder="Ex.: Corrida de domingo"
                value={activity.title}
              />
              <span className="field-help" id="title-help">{activity.title.length}/48 caracteres. Em branco, usa “{fallbackTitle}”.</span>
            </label>
          </div>
          <p className="calculation-note">{cycling
            ? 'A velocidade média usa a distância dividida pelo tempo indicado. Para entradas manuais, o RUNLAB considera o tempo informado, inclusive suas pausas.'
            : importedMetricsLocked
            ? hasIntervalCorrections ? 'O pace combinado usa o tempo total dividido pela distância total dos tiros, com as correções manuais.'
              : `O pace foi preservado da atividade normalizada e usa ${importedProvenance!.reference.durationBasis === 'timer' ? 'o tempo de cronômetro' : 'o tempo decorrido'}. Nenhum tempo em movimento foi inventado.`
            : 'O ritmo médio é calculado com base no tempo informado. Caso sua atividade tenha pausas, o resultado poderá ser diferente do registrado no seu relógio ou aplicativo.'}</p>
          </>}
        </Group>

        {user && <SaveActivity activity={validForExport ? activityForHistory(history.present) : null} />}

        {!strength && <Group title="Trajeto GPS" open>
          {!importedProvenance ? <p className="field-help">A linha exibida na edição manual é apenas ilustrativa e não representa um percurso GPS real.</p> : sessionRoute && routeDrawing?.paths.length ? <div className="route-controls">
            <p className="route-status">Trajeto real importado · {sessionRoute.originalPointCount.toLocaleString('pt-BR')} pontos originais · {routeDrawing.simplifiedPointCount.toLocaleString('pt-BR')} no desenho.</p>
            {sessionRoute.warnings.map((warning) => <p className="field-help" key={warning}>{warning}</p>)}
            <div className="field-grid">
              <label className="field">Cor do trajeto
                <input aria-label="Cor do trajeto" onChange={(event) => updateRouteAppearance({ ...routeAppearance, color: event.target.value })} type="color" value={routeAppearance.color} />
              </label>
              <label className="field">Recorte de privacidade
                <select onChange={(event) => updateRouteAppearance({ ...routeAppearance, privacyTrimMeters: Number(event.target.value) as 0 | 100 | 200 | 500 })} value={routeAppearance.privacyTrimMeters}>
                  <option value="0">Sem recorte</option><option value="100">100 m no início e fim</option><option value="200">200 m no início e fim</option><option value="500">500 m no início e fim</option>
                </select>
              </label>
            </div>
            <div className="photo-slider-grid">
              <label className="range-field"><span>Espessura <output>{routeAppearance.thickness}px</output></span><input max="12" min="1" onChange={(event) => updateRouteAppearance({ ...routeAppearance, thickness: Number(event.target.value) })} step="1" type="range" value={routeAppearance.thickness} /></label>
              <label className="range-field"><span>Tamanho <output>{routeAppearance.scale.toFixed(2)}×</output></span><input max="1.6" min="0.5" onChange={(event) => updateRouteAppearance({ ...routeAppearance, scale: Number(event.target.value) })} step="0.05" type="range" value={routeAppearance.scale} /></label>
              <label className="range-field"><span>Posição horizontal <output>{routeAppearance.offsetX}</output></span><input max="80" min="-80" onChange={(event) => updateRouteAppearance({ ...routeAppearance, offsetX: Number(event.target.value) })} step="1" type="range" value={routeAppearance.offsetX} /></label>
              <label className="range-field"><span>Posição vertical <output>{routeAppearance.offsetY}</output></span><input max="80" min="-80" onChange={(event) => updateRouteAppearance({ ...routeAppearance, offsetY: Number(event.target.value) })} step="1" type="range" value={routeAppearance.offsetY} /></label>
            </div>
            <div className="metric-toggles">
              <label><input checked={routeAppearance.visible} onChange={(event) => updateRouteAppearance({ ...routeAppearance, visible: event.target.checked })} type="checkbox" />Exibir trajeto</label>
              <label><input checked={routeAppearance.showMarkers} onChange={(event) => updateRouteAppearance({ ...routeAppearance, showMarkers: event.target.checked })} type="checkbox" />Marcar início e fim</label>
            </div>
            <p className="calculation-note">O recorte altera somente o desenho. Distância, tempo e demais métricas esportivas permanecem intactos. Ele reduz a exposição de locais sensíveis, mas não garante anonimato completo.</p>
          </div> : <div className="route-unavailable">
            <p>{isIntervals ? 'Trajeto completo oculto nesta figurinha dos tiros.' : routeDrawing?.warning ?? 'Percurso GPS não disponível nesta atividade.'}</p>
            {!isIntervals && <p className="field-help">A figurinha e as métricas continuam editáveis. Importe novamente um FIT/TCX com pelo menos dois pontos válidos para usar um trajeto real.</p>}
          </div>}
        </Group>}

        <Group title="Fotografia" open>
          <div className="photo-controls">
            <div className={`photo-upload${photoAsset ? ' photo-upload-selected' : ''}`}>
              <div>
                <ImagePlus size={22} aria-hidden="true" />
                <strong>{photoAsset ? photoAsset.name : 'Adicionar foto'}</strong>
                <span>{photoAsset ? `${photoAsset.originalWidth} × ${photoAsset.originalHeight} px` : 'JPEG, PNG ou WebP · até 15 MB e 80 MP'}</span>
              </div>
              <label className="button photo-file-button">
                {photoAsset ? 'Substituir foto' : 'Escolher foto'}
                <input
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  disabled={photoStatus.state === 'processing'}
                  onChange={(event) => {
                    void selectPhoto(event.target.files?.[0])
                    event.target.value = ''
                  }}
                  type="file"
                />
              </label>
            </div>

            {photoAsset && <>
              <p className="photo-instruction"><Crosshair size={16} aria-hidden="true" /> Arraste a foto na prévia para reposicionar. O slider também funciona por teclado e toque.</p>
              <div className="photo-slider-grid">
                <label className="range-field">
                  <span>Zoom <output>{photoAdjustments.zoom.toFixed(2)}×</output></span>
                  <input
                    aria-label="Zoom da fotografia"
                    max="3"
                    min="1"
                    onChange={(event) => updatePhotoAdjustments({ ...photoAdjustments, zoom: Number(event.target.value) })}
                    step="0.01"
                    type="range"
                    value={photoAdjustments.zoom}
                  />
                </label>
                <label className="range-field">
                  <span>Escurecimento <output>{Math.round(photoAdjustments.darkness * 100)}%</output></span>
                  <input
                    aria-label="Escurecimento da fotografia"
                    max="0.65"
                    min="0"
                    onChange={(event) => updatePhotoAdjustments({ ...photoAdjustments, darkness: Number(event.target.value) })}
                    step="0.01"
                    type="range"
                    value={photoAdjustments.darkness}
                  />
                </label>
                <label className="range-field">
                  <span>Gradiente de contraste <output>{Math.round(photoAdjustments.gradient * 100)}%</output></span>
                  <input
                    aria-label="Gradiente de contraste"
                    max="0.8"
                    min="0"
                    onChange={(event) => updatePhotoAdjustments({ ...photoAdjustments, gradient: Number(event.target.value) })}
                    step="0.01"
                    type="range"
                    value={photoAdjustments.gradient}
                  />
                </label>
              </div>
              <div className="photo-actions">
                <button className="button" onClick={() => updatePhotoAdjustments({ ...photoAdjustments, focalX: .5, focalY: .5 })} type="button"><Crosshair size={16} aria-hidden="true" />Centralizar</button>
                <button className="button" onClick={() => updatePhotoAdjustments({ ...photoAdjustments, zoom: 1, focalX: .5, focalY: .5 })} type="button"><RotateCcw size={16} aria-hidden="true" />Restaurar enquadramento</button>
                <button className="button" onClick={() => updatePhotoAdjustments({ ...photoAdjustments, darkness: defaultPhotoAdjustments.darkness, gradient: defaultPhotoAdjustments.gradient })} type="button">Restaurar contraste</button>
                <button className="button danger-button" onClick={removePhoto} type="button"><ImageOff size={16} aria-hidden="true" />Remover foto</button>
              </div>
            </>}

            <p className={`photo-feedback photo-feedback-${photoStatus.state}`} role="status" aria-live="polite">
              {photoStatus.state === 'processing' && <LoaderCircle className="spin" size={16} aria-hidden="true" />}
              {photoStatus.message || 'A foto permanece somente nesta aba e precisa ser selecionada novamente após fechar ou recarregar.'}
            </p>
            <p className="field-help">A imagem não é enviada nem gravada no rascunho. HEIC/HEIF e SVG não são aceitos. Para PNG transparente, a foto é mantida no editor, mas fica fora do arquivo.</p>
          </div>
        </Group>

        <Group title="Modelos" open>
          <div className="template-grid">{templates.map((template) =>
            <button
              aria-pressed={appearance.template === template}
              className={appearance.template === template ? 'current-template' : ''}
              key={template}
              onClick={() => updateAppearance({
                ...selectTemplate(appearance, template),
                ...(appearance.preset === 'intervals' ? { shots: { ...shotStyle, background: 'template' } } : {}),
              })}
              type="button"
            >
              <span className={`sample sample-${template.toLowerCase()}`} aria-hidden="true"><span>10,00</span></span>{template}
            </button>)}</div>
        </Group>

        <Group title="Personalização" open>
          <div className="customization-stack">
            <div className="field-grid">
              <label className="field">Cor de destaque
                <select onChange={(event) => updateAppearance({ ...appearance, accentColor: event.target.value as keyof typeof accentColors })} value={appearance.accentColor}>
                  {Object.entries(accentColors).map(([key, color]) => <option key={key} value={key}>{color.label}</option>)}
                </select>
              </label>
              <label className="field">Cor do texto
                <select onChange={(event) => updateAppearance({ ...appearance, textColor: event.target.value as TextColor })} value={appearance.textColor}>
                  {compatibleTextColors[appearance.template].map((key) => <option key={key} value={key}>{textColors[key].label}</option>)}
                </select>
              </label>
              <button className="button reset-colors" onClick={() => updateAppearance(resetTemplateColors(appearance))} type="button"><RotateCcw size={16} aria-hidden="true" />Restaurar cores</button>
            </div>

            <fieldset><legend>Organização visual</legend>
              <div className="layout-grid">{layoutOptions.map((option) => <label className={appearance.layout === option.value ? 'selected-option' : ''} key={option.value}>
                <input checked={appearance.layout === option.value} name="layout" onChange={() => updateAppearance({ ...appearance, layout: option.value })} type="radio" value={option.value} />
                <strong>{option.label}</strong><span>{option.description}</span>
              </label>)}</div>
            </fieldset>

            <fieldset><legend>Métricas visíveis</legend>
              <div className="metric-toggles">{(strength ? availableMetrics : (Object.keys(metricLabels) as MetricKey[]).filter(key => !['exercises', 'sets', cycling ? 'pace' : 'speed'].includes(key))).map((metric) => {
                const available = availableMetrics.includes(metric)
                return <label className={!available ? 'unavailable-option' : ''} key={metric}>
                  <input
                    checked={available && metricIsVisible(appearance, metric)}
                    disabled={!available}
                    onChange={(event) => updateVisibility(metric, event.target.checked)}
                    type="checkbox"
                  />
                  <span>{metricLabels[metric]}{!available && ' · preencha nos dados'}</span>
                </label>
              })}</div>
              <p aria-live="polite" className="field-error visibility-message">{visibilityMessage}</p>
            </fieldset>
          </div>
        </Group>

        <Group title="Modelos prontos" open={readyExpanded} onToggle={setReadyExpanded}>
          {readyExpanded && <ReadyLibrary appearance={appearance} data={{ ...stickerData, shotPage: 0, metrics: allMetrics.filter(metric => metric.value !== '—') }} available={availableMetrics}
            routeAvailable={!strength && Boolean(importedProvenance && routeDrawing?.paths.length)} intervalsAvailable={!strength && !cycling && shotLayout.count > 0}
            onApply={preset => { setShotPage(0); dispatchHistory({ type: 'update', next: applyReadyModel(history.present, preset, availableMetrics) }) }}
            onReset={() => updateAppearance({ ...appearance, preset: undefined })} />}
        </Group>

        {appearance.preset === 'intervals' && <Group title="Gráfico de tiros" open>
          <p className="field-help">O gráfico e os totais usam os tiros selecionados em Análises. A cor de destaque define as barras.</p>
          <div className="field-grid">
            <label className="field">Estilo do gráfico
              <select aria-label="Estilo do gráfico" value={shotStyle.detail ? 'detailed' : 'compact'} onChange={event => updateAppearance({
                ...appearance, shots: { ...shotStyle, detail: event.target.value === 'detailed' },
              })}><option value="compact">Compacto</option><option value="detailed">Detalhado</option></select>
            </label>
            <label className="field">Fundo do gráfico
              <select aria-label="Fundo do gráfico" value={shotStyle.background} onChange={event => {
                const background = event.target.value as ShotStyle['background']
                const styled = background === 'template' ? appearance : selectTemplate(appearance, background === 'paper' ? 'Clean' : 'Performance')
                updateAppearance({ ...styled, shots: { ...shotStyle, background } })
              }}><option value="template">Do template</option><option value="ink">Escuro</option><option value="paper">Claro</option></select>
            </label>
            {(['distances', 'summary'] as const).map(key => <label className="save-toggle" key={key}>
              <input type="checkbox" checked={shotStyle[key]} onChange={event => updateAppearance({
                ...appearance, shots: { ...shotStyle, [key]: event.target.checked },
              })} /> {key === 'distances' ? 'Mostrar distância por tiro' : 'Mostrar resumo da seleção'}
            </label>)}
          </div>
          {shotLayout.pages > 1 && <label className="field">Página do gráfico
            <select aria-label="Página do gráfico" value={shotLayout.page} onChange={event => setShotPage(Number(event.target.value))}>
              {Array.from({ length: shotLayout.pages }, (_, index) => <option key={index} value={index}>{index + 1} de {shotLayout.pages}</option>)}
            </select>
            <span className="field-help">Exporte uma página por vez. O resumo corresponde à seleção completa.</span>
          </label>}
          {!shotLayout.count && <p className="field-help">Abra Análises e crie uma figurinha dos tiros para preencher este gráfico.</p>}
        </Group>}

        <Group title="Modelos personalizados">
          <ModelLibrary state={history.present} format={exportFormat} disabled={exportStatus.state === 'processing'} onApply={model => {
            dispatchHistory({ type: 'update', next: applyModelStyle(history.present, model, availableMetrics) })
            setExportStatus({ state: 'idle', message: '' })
          }} />
        </Group>
        <CloudModelLibrary state={history.present} format={exportFormat} disabled={exportStatus.state === 'processing'} onApply={model => {
          setShotPage(0)
          dispatchHistory({ type: 'update', next: applyModelStyle(history.present, model, availableMetrics) })
        }} />


        <Group title="Personagem animado">
          <fieldset className="field-grid" disabled={exportStatus.state === 'processing'}>
            <label className="field">Personagem
              <select aria-label="Personagem" value={character?.kind ?? ''} onChange={event => {
                const kind = event.target.value as CharacterKind | ''
                dispatchHistory({ type: 'update', next: { ...history.present, characterPositionExplicit: kind && character ? history.present.characterPositionExplicit : undefined, character: kind ? { ...defaultCharacter, ...character, kind, visible: true } : null } })
              }}>
                <option value="">Nenhum</option>
                {Object.entries(characterNames).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
              </select>
            </label>
            {character && <>
              <label className="field">Cor do personagem
                <input type="color" value={character.color} onChange={event => dispatchHistory({ type: 'update', next: { ...history.present, character: { ...character, color: event.target.value } } })} />
              </label>
              {([
                ['size', 'Tamanho do personagem', 72, 240, 1],
                ['x', 'Posição horizontal do personagem', 0, 1, .01],
                ['y', 'Posição vertical do personagem', 0, 1, .01],
                ['speed', 'Velocidade do personagem', .6, 1.6, .05],
              ] as const).map(([key, label, min, max, step]) => <label className="range-field" key={key}>{label}
                <input type="range" min={min} max={max} step={step} value={(positionedCharacter ?? character)[key]} onChange={event => dispatchHistory({
                  type: 'update', group: `character-${key}`, next: { ...history.present, ...(key === 'speed' ? {} : { characterPositionExplicit: true }), character: {
                    ...(key === 'speed' ? character : positionedCharacter ?? character), [key]: Number(event.target.value),
                  } },
                })} onBlur={endTyping} onPointerUp={endTyping} onPointerCancel={endTyping} />
              </label>)}
              <label className="save-toggle"><input type="checkbox" checked={character.visible} onChange={event => dispatchHistory({
                type: 'update', next: { ...history.present, character: { ...character, visible: event.target.checked } },
              })} /> Mostrar personagem</label>
            </>}
          </fieldset>
        </Group>

        <Group title="Exportação" open>
          <fieldset disabled={exportStatus.state === 'processing'}>
            <legend className="export-legend">Escolha o formato</legend>
            <div className="export-list">{exportFormats.map((format) => {
              const details = exportFormatDetails[format]
              return <label className={`export-option${exportFormat === format ? ' selected-option' : ''}`} key={format}>
                <input checked={exportFormat === format} name="export-format" onChange={() => {
                  dispatchHistory({ type: 'update', next: { ...history.present, preferredFormat: format } })
                  setExportStatus({ state: 'idle', message: '' })
                }} type="radio" />
                <span><strong>{details.label}</strong><small>{details.description}</small></span>
              </label>
            })}</div>
          </fieldset>
          {character?.visible && <>
            <button type="button" className="button export-button" onClick={exportAnimation}
              disabled={!supportsVideo || exportFormat === 'transparent' || exportStatus.state === 'processing' || !validForExport}>
              Baixar MP4 animado
            </button>
            {!supportsVideo && <p className="field-help">Este navegador não disponibiliza gravação MP4 H.264. Você pode baixar PNG.</p>}
            {supportsVideo && exportFormat === 'transparent' && <p className="field-help">Escolha Story ou Feed para baixar MP4.</p>}
          </>}
          {exportStatus.state === 'processing' && exportStatus.video && <button type="button" className="button export-button" onClick={() => videoAbort.current?.abort()}>Cancelar vídeo</button>}
          <button
            className="button primary export-button"
            disabled={exportStatus.state === 'processing' || !validForExport}
            onClick={exportSticker}
            type="button"
          >
            {exportStatus.state === 'processing'
              ? <><LoaderCircle className="spin" size={18} aria-hidden="true" />Exportação em andamento…</>
              : <><Download size={18} aria-hidden="true" />Baixar {exportFormatDetails[exportFormat].label}</>}
          </button>
          <button
            className="button share-button"
            disabled={exportStatus.state === 'processing' || !validForExport}
            onClick={shareSticker}
            type="button"
          ><Share2 size={18} aria-hidden="true" />Compartilhar</button>
          {exportFormat === 'transparent' && <p className="transparent-guidance">A legibilidade depende da foto ou do fundo onde a figurinha será aplicada. Se necessário, escolha uma cor de texto com mais contraste antes de baixar.</p>}
          <p className={`export-feedback export-feedback-${exportStatus.state}`} role="status" aria-live="polite">
            {exportStatus.state === 'success' && <CheckCircle2 size={16} aria-hidden="true" />}
            {exportStatus.message || 'A imagem é criada localmente no navegador; nenhum dado é enviado.'}
          </p>
        </Group>
      </div>
    </div>
  </>
}
