import type { NormalizedActivity } from './activity-types.ts'

export const MAX_SAMPLE_GAP = 60
const MAX_SPEED = 12
export type ChartPoint = { seconds: number; value: number; segment: number; source?: 'speed' | 'distance' }
export type SeriesEdge = {
  start: number
  end: number
  from?: number
  to?: number
  bpmFrom?: number
  bpmTo?: number
  speed?: number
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
  meters: number
  seconds: number
  pace: number
  heartRate: number | null
  maximumHeartRate: number | null
  heartCoverageSeconds: number
}

export function buildActivitySeries(activity: NormalizedActivity): ActivitySeries {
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
    const validDistance = !gap && derived !== undefined && derived >= 0 && derived <= MAX_SPEED
    const recorded = next.speedMetersPerSecond
    const speed = recorded ?? (validDistance ? derived : undefined)
    const validSpeed = !gap && !paused && speed !== undefined && speed > 0 && speed <= MAX_SPEED && derived !== 0
    if (validSpeed) pace.push({ seconds: end, value: 1000 / speed, segment: paceSegment, source: recorded === undefined ? 'distance' : 'speed' })
    else paceSegment++
    edges.push({
      start, end, paused,
      ...(validDistance ? { from, to } : {}),
      ...(!gap ? { bpmFrom: previous.heartRateBpm, bpmTo: next.heartRateBpm } : {}),
      ...(validSpeed ? { speed } : {}),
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
  for (let index = firstEdgeAt(series.edges, start); index < series.edges.length; index++) {
    const edge = series.edges[index]
    if (edge.start >= end) break
    if (edge.from === undefined || edge.to === undefined || edge.start > coveredUntil) return null
    const left = Math.max(start, edge.start)
    const right = Math.min(end, edge.end)
    const duration = right - left
    const edgeDuration = edge.end - edge.start
    meters += (edge.to - edge.from) * duration / edgeDuration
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
  if (coveredUntil < end || meters <= 0) return null
  const seconds = end - start
  const hasHeartCoverage = heartEdges >= 2 && heartSeconds >= seconds * .8
  return { start, end, meters, seconds, pace: seconds * 1000 / meters,
    heartRate: hasHeartCoverage ? heartIntegral / heartSeconds : null,
    maximumHeartRate: hasHeartCoverage ? maximum : null,
    heartCoverageSeconds: hasHeartCoverage ? heartSeconds : 0 }
}

export function kilometerSplits(series: ActivitySeries) {
  const splits: Array<MeasuredRange & { kilometer: number; partial: boolean }> = []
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
      if (measured) splits.push({ ...measured, kilometer: boundary / 1000, partial: false })
      start = time
      kilometer = boundary / 1000
    }
    lastDistance = to
  }
  if (start !== undefined && lastDistance !== undefined && lastDistance > kilometer * 1000) {
    const measured = measureRange(series, { start, end: series.end })
    if (measured) splits.push({ ...measured, kilometer: kilometer + 1, partial: true })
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
