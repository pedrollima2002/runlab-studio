import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaptActivityToStudio } from './activity-to-studio.ts'
import { parseActivityBuffer } from './activity-parse.ts'
import { buildActivitySeries } from './activity-series.ts'
import { parseTcxActivity } from './activity-tcx.ts'
import { createExportSvg } from './export-engine.ts'
import { distanceFreeFitFixture } from './interval-regression-fixture.ts'
import { extractActivityRoute } from './route-geometry.ts'
import { createDefaultEditorState, parseDraft, serializeDraft } from './studio-config.ts'
import { applyModelStyle, captureModelStyle } from './studio-models.ts'
import { averageSpeedKmh, importedSport, summarizeWorkout, type Workout } from './sports.ts'

const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Biking"><Id>2026-01-01T00:00:00Z</Id>
<Lap><TotalTimeSeconds>3600</TotalTimeSeconds><DistanceMeters>30000</DistanceMeters><MaximumSpeed>12</MaximumSpeed>
<Extensions><LX><AvgCadence>78</AvgCadence><AvgWatts>150</AvgWatts></LX></Extensions>
<Track><Trackpoint><Time>2026-01-01T00:00:00Z</Time><Position><LatitudeDegrees>0</LatitudeDegrees><LongitudeDegrees>0</LongitudeDegrees></Position><DistanceMeters>0</DistanceMeters></Trackpoint>
<Trackpoint><Time>2026-01-01T00:00:10Z</Time><Position><LatitudeDegrees>0</LatitudeDegrees><LongitudeDegrees>0.002</LongitudeDegrees></Position><DistanceMeters>220</DistanceMeters></Trackpoint></Track></Lap>
</Activity></Activities></TrainingCenterDatabase>`

test('6A ciclismo: velocidade por distância e duração, inclusive TCX com tempo decorrido distinto', () => {
  const ride = parseTcxActivity(tcx, 'pedal.tcx')
  assert.equal(importedSport(ride.sport), 'cycling')
  assert.equal(averageSpeedKmh(ride.metrics.distanceMeters.value, ride.metrics.timerSeconds.value), 30)
  assert.equal(ride.metrics.elapsedSeconds.value, 10)
  assert.equal(ride.metrics.movingSeconds.value, null)
  assert.equal(averageSpeedKmh(0, 3600), null)
  assert.equal(averageSpeedKmh(30000, 0), null)
  assert.equal(averageSpeedKmh(Infinity, 3600), null)
  assert.equal(ride.metrics.averageHeartRateBpm.value, null)
  assert.equal(ride.cycling?.cadence, 78)
  assert.equal(ride.cycling?.power, 150)
  assert.ok(Math.abs(ride.cycling!.maximumSpeedKmh! - 43.2) < .001)
  assert.equal(buildActivitySeries(ride, true).pace[0].value, 1000 / 22)
  assert.ok(extractActivityRoute(ride))
  const edition = adaptActivityToStudio(ride, createDefaultEditorState())
  assert.equal(edition.sport, 'cycling')
  assert.equal(edition.character?.kind, 'bike')
  assert.equal(edition.activity.heartRate, '')
})

test('6A reconhece ciclismo em FIT válido e mantém campos ausentes ou esporte indefinido', async () => {
  const ride = await parseActivityBuffer('fit', distanceFreeFitFixture(undefined, 'cycling').buffer, 'pedal.fit')
  assert.equal(importedSport(ride.sport), 'cycling')
  assert.equal(ride.cycling?.cadence, null)
  assert.equal(ride.cycling?.power, null)
  const unknown = await parseActivityBuffer('fit', distanceFreeFitFixture().buffer, 'sem-esporte.fit')
  assert.equal(importedSport(unknown.sport), null)
  const sampleRide = parseTcxActivity(tcx.replace('<AvgCadence>78</AvgCadence><AvgWatts>150</AvgWatts>', '')
    .replace('<DistanceMeters>0</DistanceMeters></Trackpoint>', '<DistanceMeters>0</DistanceMeters><Cadence>80</Cadence><Extensions><TPX><Watts>125</Watts></TPX></Extensions></Trackpoint>'), 'pedal-amostras.tcx')
  assert.equal(sampleRide.cycling?.cadence, 80)
  assert.equal(sampleRide.cycling?.power, 125)
  const noSport = parseTcxActivity(tcx.replace(' Sport="Biking"', ''), 'sem-esporte.tcx')
  assert.equal(importedSport(noSport.sport), null)
})

test('6A musculação: séries independentes, volume por exercício/unidade e grupos únicos', () => {
  const workout: Workout = {
    notes: 'Treino de teste',
    exercises: [
      { name: 'Supino reto', unit: 'kg', primary: 'chest', secondary: ['triceps'], sets: [
        { reps: '12', load: '20' }, { reps: '10', load: '25' }, { reps: '8', load: '30' },
      ] },
      { name: 'Meu exercício', unit: 'lb', primary: 'triceps', secondary: [], sets: [{ reps: '2', load: '3,5' }, { reps: '4', load: '' }] },
    ],
  }
  const summary = summarizeWorkout(workout)
  assert.equal(summary.valid, true)
  assert.equal(summary.sets, 5)
  assert.deepEqual(summary.groups, ['chest', 'triceps'])
  assert.deepEqual(summary.volume.map(({ total, calculated, unit }) => [total, calculated, unit]), [[730, 3, 'kg'], [7, 1, 'lb']])
  const state = { ...createDefaultEditorState(), sport: 'strength' as const, workout }
  assert.deepEqual(parseDraft(serializeDraft(state)), { ok: true, state })
  const style = captureModelStyle(state, 'feed')
  assert.doesNotMatch(JSON.stringify(style), /Treino de teste|Supino reto|Meu exercício/)
  assert.equal(applyModelStyle(state, { id: 'test', name: 'Meu modelo', style }, ['exercises', 'sets']).workout, workout)
  for (const format of ['transparent', 'story', 'feed'] as const) {
    const data = { title: 'Meu treino', muscleGroups: summary.groups, metrics: [] }
    const { svg } = createExportSvg(data, state.appearance, format)
    assert.match(svg, /data-muscle="chest"/)
    assert.match(svg, /data-muscle="triceps"/)
    const hidden = createExportSvg(data, { ...state.appearance, muscleMap: false }, format).svg
    assert.doesNotMatch(hidden, /data-muscle-map/)
    assert.match(hidden, /Peito · Tríceps/)
  }
})
