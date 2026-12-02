import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseFitActivity } from './activity-fit.ts'
import { normalizeActivity } from './activity-normalization.ts'
import { canExportIntervals, detectIntervals, replaceInterval, summarizeIntervals } from './activity-intervals.ts'
import { buildActivitySeries, kilometerSplits, measureRange, timeAtDistance } from './activity-series.ts'
import { distanceFreeFitFixture, stimulusWindows } from './interval-regression-fixture.ts'
import { adaptActivityToStudio } from './activity-to-studio.ts'
import { createDefaultEditorState } from './studio-config.ts'

const epoch = Date.UTC(2026, 0, 1)
const at = (s: number) => new Date(epoch + s * 1000)
const position = (meters: number) => ({ latitude: 0, longitude: meters / 111194.9266 })
const candidate = (samples: Parameters<typeof normalizeActivity>[0]['samples']) =>
  normalizeActivity({ format: 'fit', fileName: 'sintetico.fit', samples, distance: { source: 'fit-session', value: 500 } })

test('11.1 T02/T10/T11/T14/T15/T19/T20: FIT binário 1 Hz sem record.distance', async () => {
  const activity = await parseFitActivity(distanceFreeFitFixture().buffer, 'sintetico.fit')
  assert.equal(activity.samples.length, 3026)
  assert.equal(activity.laps.length, 1)
  assert.equal(activity.laps[0].intensitySource, undefined)
  assert.equal(activity.samples.some(p => p.distanceMeters !== undefined), false)
  const series = buildActivitySeries(activity)
  const detection = detectIntervals(series, activity.laps)
  const suggested = detection.candidates.filter(row => detection.suggested.includes(row.id))
  assert.equal(detection.source, 'pace')
  assert.equal(suggested.length, stimulusWindows.length)
  for (const [i, row] of suggested.entries()) {
    assert.ok(Math.abs(row.range.start - stimulusWindows[i].start) <= 4)
    assert.ok(Math.abs(row.range.end - stimulusWindows[i].end) <= 4)
    assert.deepEqual(row.measured?.distanceSources, ['gps'])
  }
  assert.equal(activity.metrics.distanceMeters.value, 8239)
  assert.equal(activity.metrics.distanceMeters.source, 'fit-session')
  assert.ok(kilometerSplits(series).length > 5)
  const first = stimulusWindows[0]
  const choice = replaceInterval(series, [], 'manual', first)!
  const totals = summarizeIntervals(choice)
  assert.ok(canExportIntervals(totals))
  assert.equal(totals.seconds, first.end - first.start)
  assert.ok(totals.meters > 365 && totals.meters < 390)
  assert.ok(totals.heartRate! > 169)
  const studio = adaptActivityToStudio(activity, createDefaultEditorState(), totals)
  assert.equal(studio.provenance.kind, 'imported')
  if (studio.provenance.kind === 'imported') assert.equal(studio.provenance.reference.paceSecondsPerKilometer, totals.pace)
  assert.equal(activity.metrics.distanceMeters.value, 8239)
})

test('11.1 T01/T03/T04/T06/T07/T08/T09: precedência, GPS inválido e lacunas', () => {
  const withDistance = buildActivitySeries(candidate([{ timestamp: at(0), distanceMeters: 0, position: position(0) }, { timestamp: at(1), distanceMeters: 3, position: position(8) }]))
  assert.equal(withDistance.edges[0].to, 3)
  assert.equal(withDistance.edges[0].distanceSource, 'record')
  const gpsOnly = buildActivitySeries(candidate([0, 1, 2].map(i => ({ timestamp: at(i), position: position(i * 3) }))))
  assert.ok(Math.abs(measureRange(gpsOnly, { start: 0, end: 2 })!.meters! - 6) < .001)
  const speedOnly = buildActivitySeries(candidate([0, 1, 1, 2].map(i => ({ timestamp: at(i), speedMetersPerSecond: 2 + i }))))
  assert.equal(speedOnly.edges.length, 2)
  assert.equal(speedOnly.edges[1].to, 6)
  assert.deepEqual(measureRange(speedOnly, { start: 0, end: 2 })?.distanceSources, ['speed'])
  const bad = buildActivitySeries(candidate([{ timestamp: at(0), position: position(0) }, { timestamp: at(1), position: position(300) }, { timestamp: at(2), position: { latitude: 120, longitude: 0 } }, { timestamp: at(75), position: position(5) }]))
  assert.equal(measureRange(bad, { start: 0, end: 2 })?.meters, null)
  assert.equal(measureRange(bad, { start: 0, end: 75 }), null)
  const across = buildActivitySeries(candidate([{ timestamp: at(0), position: { latitude: 0, longitude: 179.99999 } }, { timestamp: at(1), position: { latitude: 0, longitude: -179.99999 } }]))
  assert.ok(across.edges[0].to! < 3)
})

test('11.1 T05/T21/T22/T30/T38: tempo independente e seleção por distância', () => {
  const empty = buildActivitySeries(candidate([]))
  assert.deepEqual(empty.edges, [])
  const timeOnly = buildActivitySeries(candidate([0, 1, 2].map(i => ({ timestamp: at(i) }))))
  const selected = replaceInterval(timeOnly, [], 'only-time', { start: 0, end: 2 })!
  const totals = summarizeIntervals(selected)!
  assert.equal(totals.seconds, 2)
  assert.equal(totals.meters, null)
  assert.equal(totals.heartRate, null)
  assert.equal(canExportIntervals(totals), false)
  const distance = buildActivitySeries(candidate([0, 1, 2].map(i => ({ timestamp: at(i), speedMetersPerSecond: 4 }))))
  assert.equal(timeAtDistance(distance, 6), 1.5)
  assert.equal(timeAtDistance(distance, 9), null)
})

test('11.1 T12–T18: durações variadas, contínuo, progressivo e picos', () => {
  function detect(speed: (time: number) => number, duration: number) {
    const rows = Array.from({ length: duration + 1 }, (_, time) => ({ timestamp: at(time), speedMetersPerSecond: speed(time) }))
    return detectIntervals(buildActivitySeries(candidate(rows)), []).suggested.length
  }
  const lengths = [70, 110, 120, 92, 130]
  assert.equal(detect(s => lengths.some((length, i) => s > i * 240 + 120 && s < i * 240 + 120 + length) ? 4.2 : 2, 1440), 5)
  assert.equal(detect(() => 3.3, 600), 0)
  assert.equal(detect(s => 2 + s / 250, 600), 0)
  assert.equal(detect(s => s % 19 === 0 ? 9 : 2, 600), 0)
})
