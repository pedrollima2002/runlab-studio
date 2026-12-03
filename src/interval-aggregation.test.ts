import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseFitActivity } from './activity-fit.ts'
import { canExportIntervals, replaceInterval, summarizeIntervals, type IntervalSelection } from './activity-intervals.ts'
import { buildActivitySeries, measureRange } from './activity-series.ts'
import { distanceFreeFitFixture, stimulusWindows } from './interval-regression-fixture.ts'
import { normalizeActivity } from './activity-normalization.ts'

const windows = stimulusWindows.slice(0, 6)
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
