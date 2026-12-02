import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FitBaseType, FitEncoder } from 'fit-file-parser'
import { parseFitActivity } from './activity-fit.ts'
import { normalizeActivity } from './activity-normalization.ts'
import { buildActivitySeries } from './activity-series.ts'
import { detectIntervals, replaceInterval, summarizeIntervals } from './activity-intervals.ts'
import { adaptActivityToStudio } from './activity-to-studio.ts'
import { createDefaultEditorState, parseDraft, serializeDraft } from './studio-config.ts'

const start = Date.UTC(2026, 0, 1)
const time = (seconds: number) => new Date(start + 1000 * seconds)
function training(speeds = [5, 2, 5, 2, 5], heartRate = true) {
  let distance = 0
  const rows = speeds.flatMap((speed, block) => Array.from({ length: 8 }, (_, index) => ({
    timestamp: time(block * 40 + (index + 1) * 5),
    distanceMeters: distance += speed * 5,
    heartRateBpm: heartRate ? 145 + block * 5 : undefined,
  })))
  return normalizeActivity({
    format: 'fit', fileName: 'sintetico.fit',
    samples: [{ timestamp: time(0), distanceMeters: 0, heartRateBpm: heartRate ? 145 : undefined }, ...rows],
    ascent: { value: 35, source: 'fit-session' }, descent: { value: 33, source: 'fit-session' },
  })
}

test('4B T18 lê workout_step binário vinculado à volta por índice', async () => {
  const encoder = new FitEncoder()
  const stamp = (number: number, seconds: number) => ({ number, size: 4, baseType: FitBaseType.Uint32, value: FitEncoder.toFitTimestamp(time(seconds)) })
  encoder.writeMessage(27, [{ number: 254, size: 2, baseType: FitBaseType.Uint16, value: 3 }, { number: 7, size: 1, baseType: FitBaseType.Enum, value: 5 }])
  encoder.writeMessage(19, [stamp(253, 30), stamp(2, 0), { number: 71, size: 2, baseType: FitBaseType.Uint16, value: 3 }])
  for (let i = 0; i <= 6; i++) encoder.writeMessage(20, [stamp(253, i * 5), { number: 5, size: 4, baseType: FitBaseType.Uint32, value: i * 2500 }])
  const bytes = Uint8Array.from(encoder.close())
  const a = await parseFitActivity(bytes.buffer, 'workout-sintetico.fit')
  assert.equal(a.laps[0].intensitySource, 'workout')
  assert.deepEqual(detectIntervals(buildActivitySeries(a), a.laps).suggested, ['lap-0'])
})

test('4B T19 distingue voltas rápidas de recuperação marcada', () => {
  const series = buildActivitySeries(training())
  const laps = Array.from({ length: 5 }, (_, i) => ({
    startedAt: time(i * 40).toISOString(), endedAt: time((i + 1) * 40).toISOString(),
    distanceMeters: i % 2 ? 80 : 200, timerSeconds: 40, ascentMeters: null, descentMeters: null,
    intensity: i % 2 ? 'rest' : 'active',
  }))
  assert.deepEqual(detectIntervals(series, laps).suggested, ['lap-0', 'lap-2', 'lap-4'])
  assert.equal(detectIntervals(series, laps).source, 'laps')
})

test('4B T20 e T23 auto-laps de km e ritmo contínuo não viram tiros', () => {
  const series = buildActivitySeries(training(Array.from({ length: 10 }, () => 5)))
  const laps = [0, 1].map(i => ({ startedAt: time(i * 200).toISOString(), endedAt: time((i + 1) * 200).toISOString(), distanceMeters: 1000, timerSeconds: 200, ascentMeters: null, descentMeters: null }))
  assert.deepEqual(detectIntervals(series, laps).suggested, [])
})

test('4B T21, T22 e T24 sugere alternância sustentada e ignora pico isolado ou poucos dados', () => {
  const a = training()
  const detected = detectIntervals(buildActivitySeries(a), [])
  assert.deepEqual(detected.candidates.map(row => row.range.start), [0, 80, 160])
  assert.equal(detected.source, 'pace')
  const spike = training([2, 2, 2])
  spike.samples[8].distanceMeters! += 10
  assert.equal(detectIntervals(buildActivitySeries(spike), []).source, 'none')
  assert.equal(detectIntervals(buildActivitySeries({ ...a, samples: a.samples.slice(0, 5) }), []).source, 'none')
})

test('4B T25–T31 seleciona e ajusta limites sem aceitar duplicação, sobreposição ou faixa inválida', () => {
  const series = buildActivitySeries(training())
  const first = replaceInterval(series, [], 'a', { start: 0, end: 40 })!
  const second = replaceInterval(series, first, 'b', { start: 80, end: 120 })!
  assert.equal(first.length, 1)
  assert.equal(second.length, 2)
  assert.equal(replaceInterval(series, second, 'c', { start: 0, end: 40 }), null)
  assert.equal(replaceInterval(series, second, 'c', { start: 39, end: 45 }), null)
  assert.equal(replaceInterval(series, second, 'a', { start: 20, end: 20 }), null)
  assert.equal(replaceInterval(series, second, 'a', { start: 20, end: 10 }), null)
  assert.equal(replaceInterval(series, second, 'a', { start: -1, end: 20 }), null)
  const adjusted = replaceInterval(series, second, 'a', { start: 2.5, end: 20 })!
  assert.equal(adjusted[0].measured.meters, 87.5)
  assert.equal(second[0].measured.meters, 200)
})

test('4B T33–T40 usa tempo/distância somados, exclui recuperações e pondera FC', () => {
  const a = training([5, 2, 4, 2, 5])
  const snapshot = structuredClone(a)
  const series = buildActivitySeries(a)
  const first = replaceInterval(series, [], 'a', { start: 0, end: 20 })!
  const selected = replaceInterval(series, first, 'b', { start: 90, end: 120 })!
  const totals = summarizeIntervals(selected)!
  assert.equal(totals.meters, 220)
  assert.equal(totals.seconds, 50)
  assert.equal(totals.pace, 50_000 / 220)
  assert.notEqual(totals.pace, 225)
  assert.equal(totals.repetitions, 2)
  assert.equal(totals.heartRate, 151)
  assert.equal(totals.maximumHeartRate, 155)
  assert.equal(summarizeIntervals([]), null)
  const noHeart = replaceInterval(buildActivitySeries(training([5], false)), [], 'a', { start: 0, end: 20 })!
  assert.equal(summarizeIntervals(noHeart)?.heartRate, null)
  assert.deepEqual(a, snapshot)
})

test('4B T42–T45 e T50 isolam referência dos tiros no mesmo editor e rascunho', () => {
  const a = training()
  const series = buildActivitySeries(a)
  const first = replaceInterval(series, [], 'a', { start: 0, end: 40 })!
  const totals = summarizeIntervals(replaceInterval(series, first, 'b', { start: 80, end: 120 })!)!
  const prior = adaptActivityToStudio(a, createDefaultEditorState())
  prior.appearance.template = 'Clean'
  prior.appearance.accentColor = 'pink'
  const state = adaptActivityToStudio(a, prior, totals)
  assert.equal(state.activity.title, '2 × 200 m — Tiros')
  assert.equal(state.activity.distance, '0,4')
  assert.equal(state.activity.duration, '1:20')
  assert.equal(state.activity.elevation, '')
  assert.equal(prior.activity.elevation, '35')
  assert.equal(state.appearance.template, 'Clean')
  assert.equal(state.appearance.accentColor, 'pink')
  assert.equal(state.provenance.kind, 'imported')
  if (state.provenance.kind === 'imported') {
    assert.equal(state.provenance.reference.paceSecondsPerKilometer, 200)
    assert.equal(state.provenance.reference.durationBasis, 'elapsed')
    assert.equal(state.provenance.reference.descentMeters, null)
  }
  assert.deepEqual(parseDraft(serializeDraft(state)), { ok: true, state })
})
