import { importedSport } from './sports.ts'
import { defaultCharacter } from './character.ts'
import type { NormalizedActivity } from './activity-types.ts'
import type { ActivityData, EditorState, ImportedActivityReference } from './studio-config.ts'
import type { ExportableIntervals } from './activity-intervals.ts'

function positive(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

function optionalNonNegative(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

function formatDecimal(value: number): string {
  return String(Math.round(value * 1_000_000) / 1_000_000).replace('.', ',')
}

function formatDuration(seconds: number): string {
  const rounded = Math.round(seconds)
  const hours = Math.floor(rounded / 3_600)
  const minutes = Math.floor((rounded % 3_600) / 60)
  const remainder = rounded % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`
}

function suggestedTitle(sport: string | null): string {
  if (sport?.toLowerCase() === 'running') return 'Corrida importada'
  if (sport?.toLowerCase() === 'walking') return 'Caminhada importada'
  if (importedSport(sport) === 'cycling') return 'Pedal importado'
  return 'Atividade importada'
}

function transferMetrics(activity: NormalizedActivity): {
  distanceMeters: number
  durationSeconds: number
  durationBasis: 'timer' | 'elapsed'
  paceSecondsPerKilometer: number
} | null {
  const distanceMeters = activity.metrics.distanceMeters.value
  const paceSecondsPerKilometer = activity.metrics.paceSecondsPerKilometer.value
  const durationBasis = activity.paceTimeBasis
  const durationSeconds = durationBasis === 'timer'
    ? activity.metrics.timerSeconds.value
    : durationBasis === 'elapsed'
      ? activity.metrics.elapsedSeconds.value
      : null
  if (!positive(distanceMeters) || !positive(durationSeconds) || !positive(paceSecondsPerKilometer) || !durationBasis) return null
  return { distanceMeters, durationSeconds, durationBasis, paceSecondsPerKilometer }
}

export function canTransferActivityToStudio(activity: NormalizedActivity): boolean {
  return transferMetrics(activity) !== null
}

export function adaptActivityToStudio(activity: NormalizedActivity, base: EditorState, intervals?: ExportableIntervals): EditorState {
  const metrics = intervals ? {
    distanceMeters: intervals.meters, durationSeconds: intervals.seconds,
    paceSecondsPerKilometer: intervals.pace, durationBasis: 'elapsed' as const,
  } : transferMetrics(activity)
  if (!metrics) throw new Error('A atividade precisa ter distância, duração e pace válidos para criar uma figurinha.')

  const cycling = !intervals && importedSport(activity.sport) === 'cycling'
  const average = intervals ? intervals.heartRate : activity.metrics.averageHeartRateBpm.value
  const maximum = intervals ? intervals.maximumHeartRate : activity.metrics.maximumHeartRateBpm.value
  const averageHeartRateBpm = positive(average) ? average : null
  const maximumHeartRateBpm = positive(maximum) ? maximum : null
  const ascentMeters = intervals ? null : optionalNonNegative(activity.metrics.ascentMeters.value)
  const descentMeters = intervals ? null : optionalNonNegative(activity.metrics.descentMeters.value)
  const intervalTitle = intervals?.uniformMeters && intervals.repetitions > 1
    ? `${intervals.repetitions} × ${intervals.uniformMeters} m — Tiros`
    : intervals ? `${intervals.repetitions} ${intervals.repetitions === 1 ? 'tiro' : 'tiros'} — Trechos selecionados` : null
  const original: ActivityData = {
    distance: formatDecimal(metrics.distanceMeters / 1_000),
    duration: formatDuration(metrics.durationSeconds),
    title: intervalTitle ?? suggestedTitle(activity.sport),
    date: activity.startedAt?.slice(0, 10) ?? '',
    heartRate: averageHeartRateBpm === null ? '' : String(Math.round(averageHeartRateBpm)),
    elevation: ascentMeters === null ? '' : formatDecimal(ascentMeters),
  }
  const reference: ImportedActivityReference = {
    format: activity.source.format,
    ...(intervals ? {
      intervalRepetitions: intervals.repetitions,
      intervalShots: intervals.shots.map(({ meters, seconds, corrected }) => ({ meters, seconds, corrected })),
      estimatedIntervalDistance: intervals.distanceSources.some(source => source !== 'record'),
      manuallyCorrectedIntervals: intervals.manuallyCorrected,
    } : {}),
    durationBasis: metrics.durationBasis,
    distanceMeters: metrics.distanceMeters,
    durationSeconds: metrics.durationSeconds,
    paceSecondsPerKilometer: metrics.paceSecondsPerKilometer,
    averageHeartRateBpm,
    maximumHeartRateBpm,
    ascentMeters,
    descentMeters,
    startedAt: activity.startedAt,
    original: { ...original },
  }

  return {
    activity: original,
    ...(cycling ? { sport: 'cycling' as const, cycling: activity.cycling } : {}),
    ...(!intervals ? { importedTimes: {
      elapsedSeconds: activity.metrics.elapsedSeconds.value,
      timerSeconds: activity.metrics.timerSeconds.value,
      movingSeconds: activity.metrics.movingSeconds.value,
    } } : {}),
    appearance: {
      ...base.appearance,
      ...(cycling && base.appearance.preset === 'intervals' ? { preset: undefined } : {}),
      visibility: {
        ...base.appearance.visibility,
        distance: true,
        duration: true,
        pace: true,
        ...(cycling ? { speed: true } : {}),
        heartRate: averageHeartRateBpm !== null,
        elevation: ascentMeters !== null,
      },
    },
    routeAppearance: { ...base.routeAppearance },
    ...(cycling ? { character: { ...(base.character ?? defaultCharacter), kind: 'bike' as const } } : base.character ? { character: { ...base.character } } : {}),
    ...(base.character && base.characterPositionExplicit ? { characterPositionExplicit: true } : {}),
    ...(base.photoPreferences ? { photoPreferences: { ...base.photoPreferences } } : {}),
    ...(base.preferredFormat ? { preferredFormat: base.preferredFormat } : {}),
    provenance: { kind: 'imported', edited: false, reference },
  }
}

export function enableManualMetricEditing(state: EditorState): EditorState {
  return state.provenance.kind === 'imported'
    ? { ...state, provenance: { ...state.provenance, edited: true } }
    : state
}

export function restoreImportedMetrics(state: EditorState): EditorState {
  if (state.provenance.kind !== 'imported') return state
  return {
    ...state,
    activity: { ...state.provenance.reference.original, title: state.activity.title },
    provenance: { ...state.provenance, edited: false },
  }
}
