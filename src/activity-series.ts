import type { ActivitySample, NormalizedActivity } from './activity-types.ts'
import { haversineMeters } from './route-geometry.ts'

export const MAX_SAMPLE_GAP = 60
const MAX_SPEED = 12
const MAX_ESTIMATE_GAP = 15
export type DistanceSource = 'record' | 'gps' | 'speed'
export const distanceSourceLabel: Record<DistanceSource, string> = {
  record: 'distância dos registros', gps: 'estimativa por GPS', speed: 'estimativa por velocidade integrada',
}
export type ChartPoint = { seconds: number; value: number; segment: number; source?: 'speed' | 'distance' }
export type SeriesEdge = {
  start: number
  end: number
  from?: number
  to?: number
  bpmFrom?: number
  bpmTo?: number
  speed?: number
  distanceSource?: DistanceSource
  continuous: boolean
  paused: boolean
}
export type ActivitySeries = {
  origin: number
  end: number
  edges: SeriesEdge[]
  pace: ChartPoint[]
  heartRate: ChartPoint[]
}
export type TimeRange = { start: number; end: number }
export type MeasuredRange = TimeRange & {
  meters: number | null
  seconds: number
  pace: number | null
  distanceSources: DistanceSource[]
  distanceCoverageSeconds: number
  heartRate: number | null
  maximumHeartRate: number | null
  heartCoverageSeconds: number
}

function trustworthySpeed(speed: number | undefined, limit: number): speed is number {
  return speed !== undefined && Number.isFinite(speed) && speed >= 0 && speed <= limit
}

function estimateDistance(previous: ActivitySample, next: ActivitySample, duration: number, paused: boolean, limit: number) {
  if (duration > MAX_ESTIMATE_GAP || paused || previous.segmentId !== next.segmentId) return undefined
  const a = previous.position
  const b = next.position
  const before = previous.speedMetersPerSecond
  const after = next.speedMetersPerSecond
  const integrated = trustworthySpeed(before, limit) && trustworthySpeed(after, limit) ? (before + after) / 2 * duration : undefined
  if (a && b) {
    const meters = haversineMeters(a, b)
    // A moving speed and identical positions signal stale GPS. Zero latitude or longitude is valid.
    const stale = meters === 0 && integrated !== undefined && integrated > duration
    if (Number.isFinite(meters) && meters <= duration * limit && !stale) return { meters, source: 'gps' as const }
  }
  if (integrated !== undefined) return { meters: integrated, source: 'speed' as const }
  return undefined
}

export function buildActivitySeries(activity: NormalizedActivity, cycling = false): ActivitySeries {
  const limit = cycling ? 40 : MAX_SPEED
  const samples = activity.samples
  const first = Date.parse(samples[0]?.timestamp ?? '')
  const started = Date.parse(activity.startedAt ?? '')
  const origin = Number.isFinite(first) ? Math.min(first, Number.isFinite(started) ? started : first) : 0
  const events = (activity.timerEvents ?? []).map(event => ({
    time: (Date.parse(event.timestamp) - origin) / 1000, running: event.running,
  })).filter(event => Number.isFinite(event.time)).sort((a, b) => a.time - b.time)
  const edges: SeriesEdge[] = []
  const pace: ChartPoint[] = []
  const heartRate: ChartPoint[] = []
  let paceSegment = 0
  let heartSegment = 0
  let timerRunning = true
  let eventIndex = 0
  let end = 0
  let accumulated = 0
  for (let index = 0; index < samples.length; index++) {
    const next = samples[index]
    end = (Date.parse(next.timestamp) - origin) / 1000
    const previous = samples[index - 1]
    const start = previous ? (Date.parse(previous.timestamp) - origin) / 1000 : end
    const duration = end - start
    while (eventIndex < events.length && events[eventIndex].time <= start) timerRunning = events[eventIndex++].running
    let paused = !timerRunning
    while (eventIndex < events.length && events[eventIndex].time < end) {
      timerRunning = events[eventIndex++].running
      paused ||= !timerRunning
    }
    const gap = duration <= 0 || duration > MAX_SAMPLE_GAP
    if (gap || previous?.heartRateBpm === undefined) heartSegment++
    if (next.heartRateBpm !== undefined) heartRate.push({ seconds: end, value: next.heartRateBpm, segment: heartSegment })
    if (!previous) continue
    const from = previous.distanceMeters
    const to = next.distanceMeters
    const derived = from !== undefined && to !== undefined ? (to - from) / duration : undefined
    const validDistance = !gap && derived !== undefined && derived >= 0 && derived <= limit
    const estimate = gap || validDistance ? undefined : estimateDistance(previous, next, duration, paused, limit)
    const distance = validDistance ? { from: from!, to: to!, distanceSource: 'record' as const }
      : estimate ? { from: accumulated, to: accumulated + estimate.meters, distanceSource: estimate.source } : {}
    accumulated = distance.to ?? accumulated
    const recorded = next.speedMetersPerSecond
    const hasRecorded = trustworthySpeed(recorded, limit)
    const speed = !gap && !paused
      ? hasRecorded ? recorded : validDistance ? derived : estimate ? estimate.meters / duration : undefined
      : undefined
    if (speed !== undefined && speed > 0) pace.push({ seconds: end, value: 1000 / speed, segment: paceSegment, source: hasRecorded ? 'speed' : 'distance' })
    else paceSegment++
    edges.push({
      start, end, paused, continuous: !gap,
      ...distance,
      ...(!gap ? { bpmFrom: previous.heartRateBpm, bpmTo: next.heartRateBpm } : {}),
      ...(speed !== undefined ? { speed } : {}),
    })
  }
  return { origin, end, edges, pace, heartRate }
}

function firstEdgeAt(edges: SeriesEdge[], seconds: number): number {
  let low = 0
  let high = edges.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (edges[middle].end <= seconds) low = middle + 1
    else high = middle
  }
  return low
}

export function measureRange(series: ActivitySeries, range: TimeRange): MeasuredRange | null {
  const { start, end } = range
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > series.end) return null
  let meters = 0
  let coveredUntil = start
  let heartSeconds = 0
  let heartIntegral = 0
  let maximum = 0
  let heartEdges = 0
  let distanceCoverageSeconds = 0
  let distanceCovered = true
  const distanceSources = new Set<DistanceSource>()
  for (let index = firstEdgeAt(series.edges, start); index < series.edges.length; index++) {
    const edge = series.edges[index]
    if (edge.start >= end) break
    if (!edge.continuous || edge.start > coveredUntil) return null
    const left = Math.max(start, edge.start)
    const right = Math.min(end, edge.end)
    const duration = right - left
    const edgeDuration = edge.end - edge.start
    if (edge.from !== undefined && edge.to !== undefined && edge.distanceSource) {
      meters += (edge.to - edge.from) * duration / edgeDuration
      distanceCoverageSeconds += duration
      distanceSources.add(edge.distanceSource)
    } else distanceCovered = false
    coveredUntil = right
    if (edge.bpmFrom !== undefined && edge.bpmTo !== undefined) {
      const interpolate = (time: number) => edge.bpmFrom! + (edge.bpmTo! - edge.bpmFrom!) * (time - edge.start) / edgeDuration
      const a = interpolate(left)
      const b = interpolate(right)
      heartIntegral += (a + b) / 2 * duration
      heartSeconds += duration
      maximum = Math.max(maximum, a, b)
      heartEdges++
    }
  }
  if (coveredUntil < end) return null
  const seconds = end - start
  const hasHeartCoverage = heartEdges >= 2 && heartSeconds >= seconds * .8
  return { start, end, meters: distanceCovered ? meters : null, seconds,
    pace: distanceCovered && meters > 0 ? seconds * 1000 / meters : null,
    distanceSources: [...distanceSources], distanceCoverageSeconds,
    heartRate: hasHeartCoverage ? heartIntegral / heartSeconds : null,
    maximumHeartRate: hasHeartCoverage ? maximum : null,
    heartCoverageSeconds: hasHeartCoverage ? heartSeconds : 0 }
}

export function timeAtDistance(series: ActivitySeries, meters: number): number | null {
  if (!Number.isFinite(meters) || meters < 0) return null
  for (const edge of series.edges) {
    const { from, to } = edge
    if (from !== undefined && to !== undefined && to > from && meters >= from && meters <= to) {
      return edge.start + (edge.end - edge.start) * (meters - from) / (to - from)
    }
  }
  return null
}

export function kilometerSplits(series: ActivitySeries) {
  const splits: Array<MeasuredRange & { meters: number; pace: number; kilometer: number; partial: boolean }> = []
  let start: number | undefined
  let kilometer = 0
  let lastDistance: number | undefined
  let highWater = 0
  for (const edge of series.edges) {
    if (edge.from === undefined || edge.to === undefined || edge.from < highWater) {
      start = undefined
      lastDistance = undefined
      continue
    }
    const { from, to } = edge
    highWater = to
    if (lastDistance !== from) start = undefined
    if (start === undefined && from % 1000 === 0) {
      start = edge.start
      kilometer = from / 1000
    }
    for (let boundary = (Math.floor(from / 1000) + 1) * 1000; boundary <= to; boundary += 1000) {
      const time = edge.start + (edge.end - edge.start) * (boundary - from) / (to - from)
      const measured = start === undefined ? null : measureRange(series, { start, end: time })
      if (measured?.meters != null && measured.pace !== null) splits.push({ ...measured, meters: measured.meters, pace: measured.pace, kilometer: boundary / 1000, partial: false })
      start = time
      kilometer = boundary / 1000
    }
    lastDistance = to
  }
  if (start !== undefined && lastDistance !== undefined && lastDistance > kilometer * 1000) {
    const measured = measureRange(series, { start, end: series.end })
    if (measured?.meters != null && measured.pace !== null) splits.push({ ...measured, meters: measured.meters, pace: measured.pace, kilometer: kilometer + 1, partial: true })
  }
  return splits
}

export function chartPath(points: ChartPoint[], x: (point: ChartPoint) => number, y: (point: ChartPoint) => number) {
  // Each bucket keeps both extremes and endpoints, in chronological order.
  const stride = Math.max(1, Math.ceil(points.length / 220))
  let previous: ChartPoint | undefined
  const commands: string[] = []
  for (let offset = 0; offset < points.length; offset += stride) {
    const last = Math.min(points.length - 1, offset + stride - 1)
    let min = offset
    let max = offset
    for (let i = offset + 1; i <= last; i++) {
      if (points[i].value < points[min].value) min = i
      if (points[i].value > points[max].value) max = i
    }
    for (const i of [...new Set([offset, min, max, last])].sort((a, b) => a - b)) {
      const point = points[i]
      commands.push(`${previous?.segment === point.segment ? 'L' : 'M'}${x(point).toFixed(2)} ${y(point).toFixed(2)}`)
      previous = point
    }
  }
  return commands.join(' ')
}
