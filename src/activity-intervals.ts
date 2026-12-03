import type { ActivityLap } from './activity-types.ts'
import type { Shot } from './interval-art.ts'
import { measureRange, type ActivitySeries, type DistanceSource, type MeasuredRange, type TimeRange } from './activity-series.ts'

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
export type IntervalCorrection = { meters: number; seconds: number; pace: number; mode: 'pace' | 'time' }
export type IntervalSelection = { id: string; measured: MeasuredRange; correction?: IntervalCorrection }

export function calculateIntervalCorrection(meters: number, mode: 'pace' | 'time', value: number): IntervalCorrection | null {
  if (!positiveFinite(meters) || !positiveFinite(value)) return null
  const seconds = mode === 'pace' ? value * meters / 1000 : value
  const pace = mode === 'pace' ? value : value * 1000 / meters
  return positiveFinite(seconds) && positiveFinite(pace) ? { meters, seconds, pace, mode } : null
}
export type IntervalIssue = { id: string; reason: 'distance' | 'time' }
export type IntervalTotals = {
  shots: Shot[]
  repetitions: number
  meters: number | null
  seconds: number
  pace: number | null
  distanceSources: DistanceSource[]
  heartRate: number | null
  maximumHeartRate: number | null
  uniformMeters: number | null
  issues: IntervalIssue[]
  manuallyCorrected: boolean
}
export type ExportableIntervals = IntervalTotals & { meters: number; pace: number }
function positiveFinite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}
export function canExportIntervals(totals: IntervalTotals | null): totals is ExportableIntervals {
  // The editor rounds to whole seconds and millionths of a kilometer.
  return totals !== null && totals.repetitions > 0 && totals.issues.length === 0
    && positiveFinite(totals.meters) && totals.meters >= .0005
    && positiveFinite(totals.seconds) && totals.seconds >= .5 && positiveFinite(totals.pace)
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
    const pace = lap.measured?.pace
    const kind = recoveryIds.has(lap.id) ? 'slow' : pace != null && nearby.some(row =>
      row.measured?.pace != null && pace * options.minimumSpeedRatio <= row.measured.pace)
      && !/^(warmup|cooldown)$/.test(lap.intensity ?? '') ? 'fast' : 'gap'
    return [...(previous && previous.end !== lap.start ? [{ start: previous.end, end: lap.start, kind: 'gap' as const }] : []),
      { start: lap.start, end: lap.end, kind }]
  })
  const fromLaps = new Set(repeatedFastRuns(lapRuns, options).map(run => run.start))
  if (fromLaps.size) return { candidates: lapCandidates, suggested: locatable.filter(lap => fromLaps.has(lap.start)).map(lap => lap.id), source: 'laps' as const }

  const speeds = series.edges.map(edge => edge.end - edge.start <= options.maximumSampleSeconds ? edge.speed : undefined)
  const smoothed = speeds.map((speed, i) => {
    if (series.edges[i].paused || !series.edges[i].continuous) return undefined
    const window = speed === undefined ? [] : [speed]
    for (const direction of [-1, 1]) {
      for (let n = i + direction; n >= 0 && n < speeds.length && Math.abs(n - i) <= 12 && Math.abs(series.edges[n].end - series.edges[i].end) <= 4; n += direction) {
        if (speeds[n] === undefined) break
        window.push(speeds[n]!)
      }
    }
    return speed !== undefined || window.length >= 4 ? window.sort((a, b) => a - b)[Math.floor(window.length / 2)] : undefined
  })
  const validSpeeds = smoothed.filter((speed): speed is number => speed !== undefined).sort((a, b) => a - b)
  const lower = validSpeeds[Math.floor(validSpeeds.length * .35)]
  const upper = validSpeeds[Math.floor(validSpeeds.length * .88)]
  if (validSpeeds.length < 8 || upper <= 0 || upper < lower * options.minimumSpeedRatio || upper === lower) {
    return { candidates: lapCandidates, suggested: [], source: 'none' as const }
  }
  const runs: DetectionRun[] = []
  for (const [index, edge] of series.edges.entries()) {
    const previous = runs.at(-1)
    const threshold = lower + (upper - lower) * (previous?.kind === 'fast' ? .4 : .6)
    const speed = smoothed[index]
    const kind = speed === undefined ? 'gap' : speed >= threshold ? 'fast' : 'slow'
    if (previous && previous.kind === kind && previous.end === edge.start) previous.end = edge.end
    else runs.push({ start: edge.start, end: edge.end, kind })
  }
  // Ignore brief churn around the threshold while preserving gaps in coverage.
  for (let i = runs.length - 2; i > 0; i--) {
    const kind = runs[i].kind
    const surrounding = runs[i - 1].kind
    if (kind !== 'gap' && surrounding !== 'gap' && surrounding !== kind && runs[i + 1].kind === surrounding && runs[i].end - runs[i].start <= 6) {
      runs[i - 1].end = runs[i + 1].end
      runs.splice(i, 2)
    }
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
  const issues: IntervalIssue[] = []
  const metrics = selection.map(item => item.correction ?? item.measured)
  for (const [index, metric] of metrics.entries()) {
    const { id } = selection[index]
    if (!positiveFinite(metric.meters)) issues.push({ id, reason: 'distance' })
    if (!positiveFinite(metric.seconds)) issues.push({ id, reason: 'time' })
  }
  const sumMeters = metrics.reduce((total, row) => total + (row.meters ?? 0), 0)
  const meters = issues.some(issue => issue.reason === 'distance') || !positiveFinite(sumMeters) ? null : sumMeters
  const seconds = metrics.reduce((total, row) => total + row.seconds, 0)
  const combinedPace = meters !== null && positiveFinite(seconds) ? seconds * 1000 / meters : null
  const heartSeconds = ranges.reduce((total, row) => total + row.heartCoverageSeconds, 0)
  const measuredSeconds = ranges.reduce((total, row) => total + row.seconds, 0)
  const hasHeartCoverage = positiveFinite(measuredSeconds) && positiveFinite(heartSeconds) && heartSeconds >= measuredSeconds * .8
  const uniform = metrics[0].meters
  const sameDistance = meters !== null && positiveFinite(uniform) && metrics.every(row => positiveFinite(row.meters) && Math.abs(row.meters - uniform) < 1)
  return {
    repetitions: ranges.length, meters, seconds, pace: issues.length === 0 && positiveFinite(combinedPace) ? combinedPace : null,
    issues,
    shots: metrics.map((row, index) => ({ meters: row.meters, seconds: row.seconds, corrected: Boolean(selection[index].correction) })),
    distanceSources: [...new Set(selection.flatMap(item => item.correction ? [] : item.measured.distanceSources))],
    manuallyCorrected: selection.some(item => item.correction !== undefined),
    heartRate: hasHeartCoverage ? ranges.reduce((total, row) => total + (row.heartRate ?? 0) * row.heartCoverageSeconds, 0) / heartSeconds : null,
    maximumHeartRate: hasHeartCoverage ? ranges.reduce((max, row) => Math.max(max, row.maximumHeartRate ?? 0), 0) : null,
    uniformMeters: sameDistance ? Math.round(uniform) : null,
  }
}
