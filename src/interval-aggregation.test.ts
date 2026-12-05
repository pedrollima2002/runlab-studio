import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseFitActivity } from './activity-fit.ts'
import { calculateIntervalCorrection, canExportIntervals, replaceInterval, summarizeIntervals, type IntervalSelection } from './activity-intervals.ts'
import { adaptActivityToStudio } from './activity-to-studio.ts'
import { createDefaultEditorState } from './studio-config.ts'
import { buildActivitySeries, measureRange } from './activity-series.ts'
import { distanceFreeFitFixture, stimulusWindows } from './interval-regression-fixture.ts'
import { normalizeActivity } from './activity-normalization.ts'

const windows = stimulusWindows.slice(0, 6)

test('11.3 calcula distância + pace ou tempo em ambas as direções', () => {
  assert.deepEqual(calculateIntervalCorrection(400, 'pace', 270), { meters: 400, seconds: 108, pace: 270, mode: 'pace' })
  assert.equal(calculateIntervalCorrection(400, 'time', 108)?.pace, 270)
  assert.equal(calculateIntervalCorrection(400, 'time', 3605)?.seconds, 3605)
  assert.equal(calculateIntervalCorrection(401, 'pace', 270)?.seconds, 108.27)
  assert.equal(calculateIntervalCorrection(0, 'pace', 270), null)
  assert.equal(calculateIntervalCorrection(400, 'time', 0), null)
})

test('11.3 soma correções sucessivas sem alterar as janelas medidas e transfere ao Estúdio', async () => {
  const { selected } = await sixIntervals(windows[2].start + 2)
  const corrected = selected.slice(1, 3).map((item, index) => ({
    ...item,
    correction: index ? calculateIntervalCorrection(600, 'time', 180)! : calculateIntervalCorrection(400, 'pace', 270)!,
  }))
  const totals = summarizeIntervals(corrected)
  assert.ok(canExportIntervals(totals))
  assert.equal(totals.meters, 1000)
  assert.equal(totals.seconds, 288)
  assert.equal(totals.pace, 288)
  assert.equal(totals.manuallyCorrected, true)
  assert.ok(totals.heartRate !== null)
  assert.equal(corrected[1].measured, selected[2].measured)
  assert.equal(corrected[1].measured.meters, null)
  const activity = await parseFitActivity(distanceFreeFitFixture().buffer, 'sintetico.fit')
  const studio = adaptActivityToStudio(activity, createDefaultEditorState(), totals)
  assert.equal(studio.activity.duration, '4:48')
  assert.ok(studio.provenance.kind === 'imported' && studio.provenance.reference.manuallyCorrectedIntervals)
  assert.deepEqual(studio.provenance.reference.intervalShots, [
    { meters: 400, seconds: 108, corrected: true },
    { meters: 600, seconds: 180, corrected: true },
  ])
})
async function sixIntervals(uncoveredSecond?: number) {
  const activity = await parseFitActivity(distanceFreeFitFixture(uncoveredSecond).buffer, 'sintetico.fit')
  const series = buildActivitySeries(activity)
  const selected = windows.map((range, index) => ({ id: String(index), measured: measureRange(series, range)! }))
  return { series, selected }
}

test('11.2 T01/T02/T07/T10–T12/T15: seis tiros FIT, GPS, tempo somado e pace ponderado', async () => {
  const { selected } = await sixIntervals()
  assert.ok(canExportIntervals(summarizeIntervals(selected.slice(0, 1))))
  const totals = summarizeIntervals(selected)
  assert.ok(canExportIntervals(totals))
  assert.equal(totals.repetitions, 6)
  assert.equal(totals.seconds, windows.reduce((sum, range) => sum + range.end - range.start, 0))
  assert.ok(totals.seconds < windows[5].end - windows[0].start)
  assert.equal(totals.meters, selected.reduce((sum, row) => sum + row.measured.meters!, 0))
  assert.equal(totals.pace, totals.seconds * 1000 / totals.meters)
})

test('11.2 T03/T13/T14/T16/T17: o terceiro tiro bloqueia e o sexto mantém a distância', async () => {
  const { series, selected } = await sixIntervals(windows[2].start + 2)
  assert.ok(selected[5].measured.meters! > 0)
  assert.equal(selected[2].measured.meters, null)
  assert.equal(selected[2].measured.distanceCoverageSeconds, selected[2].measured.seconds - 2)
  const totals = summarizeIntervals(selected)!
  assert.equal(totals.meters, null)
  assert.equal(totals.pace, null)
  assert.deepEqual(totals.issues, [{ id: '2', reason: 'distance' }])
  assert.equal(canExportIntervals(totals), false)
  assert.ok(canExportIntervals(summarizeIntervals(selected.filter(row => row.id !== '2'))))
  const adjusted = replaceInterval(series, selected, '2', { ...windows[2], start: windows[2].start + 4 })!
  assert.ok(canExportIntervals(summarizeIntervals(adjusted)))
})

test('11.2 T04–T06: zero, undefined e NaN não escapam da validação', async () => {
  const { selected } = await sixIntervals()
  for (const meters of [0, undefined, NaN, Infinity, -1]) {
    const changed = [...selected]
    changed[2] = { id: '2', measured: { ...changed[2].measured, meters } } as IntervalSelection
    const totaled = summarizeIntervals(changed)
    assert.deepEqual(totaled?.issues, [{ id: '2', reason: 'distance' }])
    assert.equal(totaled?.meters, null)
    assert.equal(canExportIntervals(totaled), false)
  }
})

test('11.2 T08/T09: GPS e velocidade integrada compõem o mesmo total', () => {
  const activity = normalizeActivity({ format: 'fit', fileName: 'misto.fit', samples: [0, 1, 2, 3].map(second => ({
    timestamp: new Date(Date.UTC(2026, 0, 1) + second * 1000),
    speedMetersPerSecond: 4,
    position: second <= 1 ? { latitude: 0, longitude: second * .00003 } : undefined,
  })) })
  const series = buildActivitySeries(activity)
  const first = replaceInterval(series, [], 'gps', { start: 0, end: 1 })!
  const selected = replaceInterval(series, first, 'speed', { start: 2, end: 3 })!
  const totals = summarizeIntervals(selected)
  assert.ok(canExportIntervals(totals))
  assert.deepEqual(totals.distanceSources, ['gps', 'speed'])
  assert.ok(Math.abs(totals.meters - (first[0].measured.meters! + 4)) < 1e-9)
})
