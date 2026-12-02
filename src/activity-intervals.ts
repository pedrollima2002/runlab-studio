import type { ActivityLap } from './activity-types.ts'
import { measureRange, type ActivitySeries, type MeasuredRange, type TimeRange } from './activity-series.ts'

export const intervalDetectionDefaults = { minimumEffortSeconds: 20, minimumRecoverySeconds: 15, minimumSpeedRatio: 1.25, maximumSampleSeconds: 15 }
type DetectionOptions = typeof intervalDetectionDefaults
export type IntervalCandidate = {
  id: string
  label: string
  range: TimeRange
  measured: MeasuredRange | null
  intensity?: string
  intensitySource?: ActivityLap['intensitySource']
}
export type IntervalSelection = { id: string; measured: MeasuredRange }
export type IntervalTotals = {
  repetitions: number
  meters: number
  seconds: number
  pace: number
  heartRate: number | null
  maximumHeartRate: number | null
  uniformMeters: number | null
}
type DetectionRun = TimeRange & { kind: 'fast' | 'slow' | 'gap' }

function separated<T extends TimeRange>(ranges: T[]): T[] {
  const ordered = [...ranges].sort((a, b) => a.start - b.start)
  return ordered.filter((range, i) => !(ordered[i - 1]?.end > range.start || ordered[i + 1]?.start < range.end))
}

function repeatedFastRuns(runs: DetectionRun[], options: DetectionOptions): TimeRange[] {
  const strong = (run: DetectionRun | undefined) => run?.kind === 'fast' && run.end - run.start >= options.minimumEffortSeconds
  const matched = new Set<DetectionRun>()
  for (let i = 1; i + 1 < runs.length; i++) {
    const recovery = runs[i]
    if (recovery.kind !== 'slow' || recovery.end - recovery.start < options.minimumRecoverySeconds) continue
    if (strong(runs[i - 1]) && strong(runs[i + 1])) {
      matched.add(runs[i - 1])
      matched.add(runs[i + 1])
    }
  }
  return [...matched]
}

export function detectIntervals(series: ActivitySeries, laps: ActivityLap[], options = intervalDetectionDefaults) {
  const lapCandidates: IntervalCandidate[] = laps.map((lap, index) => {
    const range = {
      start: (Date.parse(lap.startedAt ?? '') - series.origin) / 1000,
      end: (Date.parse(lap.endedAt ?? '') - series.origin) / 1000,
    }
    return { id: `lap-${index}`, label: `Volta ${index + 1}`, range, measured: measureRange(series, range),
      intensity: lap.intensity, intensitySource: lap.intensitySource }
  })
  const locatable = separated(lapCandidates.filter(lap => lap.measured).map(lap => ({ ...lap, ...lap.range })))
  const explicit = locatable.filter(lap => lap.intensity === 'interval')
  const workoutHasRecovery = locatable.some(lap => lap.intensitySource === 'workout' && /^(rest|recovery)$/.test(lap.intensity ?? ''))
  const marked = explicit.length ? explicit : locatable.filter(lap =>
    workoutHasRecovery && lap.intensitySource === 'workout' && lap.intensity === 'active')
  if (marked.length) return { candidates: lapCandidates, suggested: marked.map(lap => lap.id), source: 'marked' as const }

  // Lap pace is meaningful only when elapsed time and cumulative distance cover the lap.
  const markedRecovery = locatable.filter(lap => /^(rest|recovery)$/.test(lap.intensity ?? ''))
  const recoveryIds = new Set(markedRecovery.map(lap => lap.id))
  const lapRuns: DetectionRun[] = locatable.flatMap((lap, index) => {
    const previous = locatable[index - 1]
    const nearby = [previous, locatable[index + 1]].filter(row => row && recoveryIds.has(row.id))
    const kind = recoveryIds.has(lap.id) ? 'slow' : nearby.some(row =>
      lap.measured!.pace * options.minimumSpeedRatio <= row.measured!.pace)
      && !/^(warmup|cooldown)$/.test(lap.intensity ?? '') ? 'fast' : 'gap'
    return [...(previous && previous.end !== lap.start ? [{ start: previous.end, end: lap.start, kind: 'gap' as const }] : []),
      { start: lap.start, end: lap.end, kind }]
  })
  const fromLaps = new Set(repeatedFastRuns(lapRuns, options).map(run => run.start))
  if (fromLaps.size) return { candidates: lapCandidates, suggested: locatable.filter(lap => fromLaps.has(lap.start)).map(lap => lap.id), source: 'laps' as const }

  const validSpeeds = series.edges.flatMap(edge => {
    if (edge.paused || edge.end - edge.start > options.maximumSampleSeconds || edge.from === undefined || edge.to === undefined) return []
    return [(edge.to - edge.from) / (edge.end - edge.start)]
  }).sort((a, b) => a - b)
  const lower = validSpeeds[Math.floor(validSpeeds.length * .25)]
  const upper = validSpeeds[Math.floor(validSpeeds.length * .8)]
  if (validSpeeds.length < 8 || upper <= 0 || upper < lower * options.minimumSpeedRatio || upper === lower) {
    return { candidates: lapCandidates, suggested: [], source: 'none' as const }
  }
  const threshold = (lower + upper) / 2
  const runs: DetectionRun[] = []
  for (const edge of series.edges) {
    const duration = edge.end - edge.start
    const kind = edge.paused || edge.from === undefined || edge.to === undefined || duration > options.maximumSampleSeconds
      ? 'gap' : (edge.to - edge.from) / duration >= threshold ? 'fast' : 'slow'
    const previous = runs.at(-1)
    if (previous && previous.kind === kind && previous.end === edge.start) previous.end = edge.end
    else runs.push({ start: edge.start, end: edge.end, kind })
  }
  const inferred = repeatedFastRuns(runs, options).flatMap((range, index): IntervalCandidate[] => {
    const measured = measureRange(series, range)
    return measured ? [{ id: `auto-${index}`, label: `Sugestão ${index + 1}`, range, measured }] : []
  })
  return { candidates: [...lapCandidates, ...inferred], suggested: inferred.map(row => row.id), source: inferred.length ? 'pace' as const : 'none' as const }
}

export function replaceInterval(series: ActivitySeries, selection: IntervalSelection[], id: string, range: TimeRange): IntervalSelection[] | null {
  const measured = measureRange(series, range)
  if (!measured || selection.some(item => item.id !== id && item.measured.start < range.end && range.start < item.measured.end)) return null
  return [...selection.filter(item => item.id !== id), { id, measured }].sort((a, b) => a.measured.start - b.measured.start)
}

export function summarizeIntervals(selection: IntervalSelection[]): IntervalTotals | null {
  if (!selection.length) return null
  const ranges = selection.map(item => item.measured)
  if (separated(ranges).length !== ranges.length) return null
  const meters = ranges.reduce((total, row) => total + row.meters, 0)
  const seconds = ranges.reduce((total, row) => total + row.seconds, 0)
  const heartSeconds = ranges.reduce((total, row) => total + row.heartCoverageSeconds, 0)
  const hasHeartCoverage = heartSeconds >= seconds * .8
  const uniform = ranges.every(row => Math.round(row.meters) === Math.round(ranges[0].meters))
  return {
    repetitions: ranges.length, meters, seconds, pace: seconds * 1000 / meters,
    heartRate: hasHeartCoverage ? ranges.reduce((total, row) => total + (row.heartRate ?? 0) * row.heartCoverageSeconds, 0) / heartSeconds : null,
    maximumHeartRate: hasHeartCoverage ? ranges.reduce((max, row) => Math.max(max, row.maximumHeartRate ?? 0), 0) : null,
    uniformMeters: uniform ? Math.round(ranges[0].meters) : null,
  }
}
