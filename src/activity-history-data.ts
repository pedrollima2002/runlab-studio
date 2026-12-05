import { calculateAveragePace, parseDurationSeconds } from './pace.ts'
import { averageSpeedKmh, emptyWorkout, isWorkout, loadNumber, repetitionNumber, summarizeWorkout, type EnduranceMetrics, type SportActivity } from './sports.ts'
import type { EditorState } from './studio-config.ts'

type WithoutId<T> = T extends { id: string } ? Omit<T, 'id'> : never
export type HistoryDraft = WithoutId<SportActivity>

export function activityForHistory(state: EditorState): HistoryDraft | null {
  const { activity } = state
  const date = activity.date
  const sport = state.sport ?? 'running'
  const title = activity.title.trim() || (sport === 'strength' ? 'Treino de musculação' : sport === 'cycling' ? 'Pedal' : 'Corrida')
  const reference = state.provenance.kind === 'imported' ? state.provenance.reference : null
  const useOriginal = state.provenance.kind === 'imported' && !state.provenance.edited
  const source = reference?.format ?? 'manual'
  if (sport === 'strength') {
    const durationSeconds = parseDurationSeconds(activity.duration)
    const workout = state.workout ?? emptyWorkout
    if (!isWorkout(workout) || !summarizeWorkout(workout).valid || (activity.duration.trim() && durationSeconds === null)) return null
    return { sport, title, date, durationSeconds, source: 'manual', notes: workout.notes.trim(),
      metrics: { exercises: workout.exercises.map(({ name, primary, secondary, unit, sets }) => ({
        name: name.trim(), primary, secondary: [...new Set(secondary.filter(group => group !== primary))], unit,
        sets: sets.map(({ reps, load }) => ({ reps: reps.trim(), load: load.trim() })),
      })) },
    }
  }

  const manual = calculateAveragePace(activity.distance, activity.duration)
  if ((!reference || !useOriginal) && !manual.ok) return null
  const durationSeconds = reference && useOriginal ? reference.durationSeconds : manual.ok ? manual.durationSeconds : null
  const distanceMeters = reference && useOriginal ? reference.distanceMeters : manual.ok ? manual.distanceKm * 1000 : null
  if (!durationSeconds || !distanceMeters) return null
  const heartRate = activity.heartRate.trim() ? Number(activity.heartRate) : null
  const elevation = activity.elevation.trim() ? Number(activity.elevation.replace(',', '.')) : null
  if ((heartRate !== null && (!Number.isInteger(heartRate) || heartRate < 1 || heartRate > 250))
    || (elevation !== null && (!Number.isFinite(elevation) || elevation < 0))) return null
  const metrics: EnduranceMetrics = { distanceMeters, heartRate, elevation }
  if (reference && useOriginal) Object.assign(metrics, state.importedTimes, {
    heartRate: reference.averageHeartRateBpm,
    elevation: reference.ascentMeters,
    maximumHeartRate: reference.maximumHeartRateBpm,
    descent: reference.descentMeters,
    timeBasis: reference.durationBasis,
  })
  if (sport === 'cycling') {
    const speedKmh = averageSpeedKmh(distanceMeters, durationSeconds)
    if (!speedKmh) return null
    return { sport, title, date, source, durationSeconds, metrics: { ...metrics, ...state.cycling, speedKmh } }
  }
  return { sport, title, date, source, durationSeconds, metrics: {
    ...metrics, paceSecondsPerKm: durationSeconds * 1000 / distanceMeters,
    ...(reference?.intervalRepetitions ? { shots: reference.intervalRepetitions } : {}),
  } }
}

export function activityRecord(activity: HistoryDraft) {
  return { sport: activity.sport, title: activity.title, activity_date: activity.date || null,
    duration_seconds: activity.durationSeconds, source: activity.source, notes: activity.notes || null, metrics: activity.metrics }
}

export async function historyId(activity: HistoryDraft) {
  const bytes = new TextEncoder().encode(JSON.stringify(activityRecord(activity)))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 16)
  hash[6] = (hash[6] & 0x0f) | 0x80
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export function enduranceEvolution(activities: Array<Extract<SportActivity, { sport: 'running' | 'cycling' }>>) {
  const distance = activities.reduce((total, activity) => total + activity.metrics.distanceMeters, 0)
  const reference = activities.find(activity => activity.date)
  const comparable = !reference ? [] : activities.filter(activity => activity.date && activity.sport === reference.sport
    && activity.metrics.timeBasis === reference.metrics.timeBasis
    && activity.source === reference.source
    && (activity.sport !== 'running' || reference.sport !== 'running' || !!activity.metrics.shots === !!reference.metrics.shots)
    && Math.abs(activity.metrics.distanceMeters / reference.metrics.distanceMeters - 1) <= .1000001)
  const meters = comparable.reduce((sum, item) => sum + item.metrics.distanceMeters, 0)
  const seconds = comparable.reduce((sum, item) => sum + (item.durationSeconds ?? 0), 0)
  return { distance, comparable, reference, pace: meters && seconds ? seconds * 1000 / meters : null, speed: averageSpeedKmh(meters, seconds) }
}

export function exerciseEvolution(activities: Array<Extract<SportActivity, { sport: 'strength' }>>) {
  const exercises = new Map<string, { name: string; unit: 'kg' | 'lb'; records: { date: string; id: string; load: number | null; reps: number }[] }>()
  for (const activity of activities) {
    if (!activity.date) continue
    const current = new Map<string, { name: string; unit: 'kg' | 'lb'; load: number | null; reps: number }>()
    for (const exercise of activity.metrics.exercises) {
      const key = exercise.name.trim().toLocaleLowerCase('pt-BR') + ':' + exercise.unit
      const summary = current.get(key) ?? { name: exercise.name, unit: exercise.unit, load: null, reps: 0 }
      for (const set of exercise.sets) {
        const load = loadNumber(set.load)
        if (load !== null) summary.load = Math.max(summary.load ?? 0, load)
        summary.reps += repetitionNumber(set.reps) ?? 0
      }
      current.set(key, summary)
    }
    for (const [key, exercise] of current) {
      const info = exercises.get(key) ?? { name: exercise.name, unit: exercise.unit, records: [] }
      info.records.push({ date: activity.date, id: activity.id, load: exercise.load, reps: exercise.reps })
      exercises.set(key, info)
    }
  }
  return exercises
}

export function weeklyFrequency(activities: SportActivity[]) {
  const weeks = new Map<string, number>()
  for (const activity of activities) {
    if (!activity.date) continue
    const date = new Date(activity.date + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
    const week = date.toISOString().slice(0, 10)
    weeks.set(week, (weeks.get(week) ?? 0) + 1)
  }
  return [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }))
}
