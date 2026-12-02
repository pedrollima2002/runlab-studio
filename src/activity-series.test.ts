import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeActivity } from './activity-normalization.ts'
import { normalizeFit } from './activity-fit.ts'
import { parseTcxActivity } from './activity-tcx.ts'
import { buildActivitySeries, chartPath, kilometerSplits } from './activity-series.ts'

const timestamp = (seconds: number) => new Date(Date.UTC(2026, 0, 1) + seconds * 1000)
const samples = (meters: number) => Array.from({ length: meters / 50 + 1 }, (_, index) => ({
  timestamp: timestamp(index * 15), distanceMeters: index * 50, heartRateBpm: 155,
}))
const activity = (meters: number) => normalizeActivity({ format: 'fit', fileName: 'synthetic.fit', samples: samples(meters) })
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`)

test('4B T01 FIT normalizado fornece uma série de ritmo', () => {
  const fit = normalizeFit({ records: samples(1000).map(s => ({ timestamp: s.timestamp, distance: s.distanceMeters, position_lat: 0, position_long: 0 })) } as never, 'sintetico.fit')
  assert.equal(buildActivitySeries(fit).pace.length, 20)
})
test('4B T02 TCX sem GPS fornece série de ritmo', () => {
  const track = samples(1000).map(s => `<Trackpoint><Time>${s.timestamp.toISOString()}</Time><DistanceMeters>${s.distanceMeters}</DistanceMeters></Trackpoint>`).join('')
  const tcx = parseTcxActivity(`<TrainingCenterDatabase><Activities><Activity><Lap><Track>${track}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`, 'sintetico.tcx')
  assert.equal(buildActivitySeries(tcx).pace[0].value, 300)
  assert.deepEqual(buildActivitySeries(tcx).heartRate, [])
})
test('4B T03 converte velocidade registrada mesmo sem distância acumulada', () => {
  const a = normalizeActivity({ format: 'fit', fileName: 'speed.fit', samples: [{ timestamp: timestamp(0) }, { timestamp: timestamp(8), speedMetersPerSecond: 4 }] })
  assert.equal(buildActivitySeries(a).pace[0].value, 250)
  assert.equal(buildActivitySeries(a).pace[0].source, 'speed')
})
test('4B T04 timestamps duplicados não produzem tempo zero', () => {
  const input = samples(100)
  const a = normalizeActivity({ format: 'fit', fileName: 'duplicate.fit', samples: [...input, input[1]] })
  assert.equal(buildActivitySeries(a).pace.length, 2)
})
test('4B T05 e T17 pausa FIT quebra a série de pace e o split permanece decorrido', () => {
  const rows = [...samples(500), ...samples(500).slice(1).map(s => ({ ...s, timestamp: new Date(s.timestamp.getTime() + 180_000), distanceMeters: s.distanceMeters + 500 }))]
  rows.splice(11, 0, { timestamp: timestamp(180), distanceMeters: 500, heartRateBpm: 150 })
  const a = normalizeFit({ records: rows.map(s => ({ timestamp: s.timestamp, distance: s.distanceMeters, speed: 3 })),
    events: [{ timestamp: timestamp(150), event: 'timer', event_type: 'stop' }, { timestamp: timestamp(180), event: 'timer', event_type: 'start' }] } as never, 'pause.fit')
  const series = buildActivitySeries(a)
  assert.equal(series.pace.some(p => p.seconds === 180), false)
  assert.equal(kilometerSplits(series)[0].seconds, 330)
})
test('4B T06 e T08 amostras insuficientes e FC ausente permanecem vazias', () => {
  const series = buildActivitySeries(normalizeActivity({ format: 'fit', fileName: 'empty.fit' }))
  assert.deepEqual([series.pace, series.heartRate, kilometerSplits(series)], [[], [], []])
})
test('4B T07 preserva a FC da amostra', () => assert.equal(buildActivitySeries(activity(1000)).heartRate[0].value, 155))
test('4B T09 reduz a densidade sem perder extremos nem cruzar lacunas', () => {
  const points = Array.from({ length: 10000 }, (_, seconds) => ({ seconds, value: seconds === 7139 ? 199 : 150, segment: seconds < 5000 ? 0 : 1 }))
  const path = chartPath(points, p => p.seconds, p => p.value)
  assert.ok(path.length < 16000)
  assert.match(path, /7139\.00 199\.00/)
  assert.equal(path.match(/M/g)?.length, 2)
})
test('4B T11, T12 e T16 calculam quilômetros, fração e pace', () => {
  const splits = kilometerSplits(buildActivitySeries(activity(10_100)))
  assert.equal(splits.length, 11)
  assert.equal(splits.filter(s => !s.partial).length, 10)
  near(splits[10].meters, 100)
  near(splits[0].pace, 300)
})
test('4B T13 e T14 interpolam 1 km sem usar distância declarada de lap', () => {
  const a = activity(1050)
  a.laps.push({ startedAt: timestamp(0).toISOString(), endedAt: timestamp(300).toISOString(),
    distanceMeters: 940, timerSeconds: 300, ascentMeters: null, descentMeters: null })
  for (const s of a.samples) s.distanceMeters! *= 1.02
  const split = kilometerSplits(buildActivitySeries(a))[0]
  near(split.end, 1000 / 51 * 15)
  near(split.meters, 1000)
})
test('4B T15 não inventa quilometragem em lacuna, salto ou resumo divergente', () => {
  const a = activity(1100)
  a.samples[7].distanceMeters = undefined
  a.samples[8].distanceMeters = 400_000
  a.metrics.distanceMeters.value = 10_000
  assert.equal(kilometerSplits(buildActivitySeries(a)).some(split => !split.partial), false)
})
