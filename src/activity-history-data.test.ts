import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityForHistory, activityRecord, enduranceEvolution, exerciseEvolution, historyId, weeklyFrequency } from './activity-history-data.ts'
import { isPublicBrowserKey } from './supabase-public-key.ts'
import { createDefaultEditorState } from './studio-config.ts'
import { captureModelStyle } from './studio-models.ts'
import { planModelImport } from './model-sync.ts'
import type { SportActivity } from './sports.ts'

test('6B envia somente dados normalizados e deduplica salvamentos idênticos', async () => {
  const base = createDefaultEditorState()
  const state = { ...base, route: { latitude: -23, longitude: -46 }, photo: 'blob:sensivel', activity: { ...base.activity, distance: '30', duration: '1:00:00' }, sport: 'cycling' as const }
  const draft = activityForHistory(state)
  assert.ok(draft && 'speedKmh' in draft.metrics)
  assert.equal(draft.metrics.speedKmh, 30)
  const raw = JSON.stringify(activityRecord(draft))
  assert.doesNotMatch(raw, /latitude|longitude|sensivel|paceSecondsPerKm/)
  const id = await historyId(draft)
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(await historyId(draft), id)
  assert.notEqual(await historyId({ ...draft, title: 'Outro pedal' }), id)
})

test('6B evolução compara distância, esporte, origem e base de tempo compatíveis', () => {
  const draft = activityForHistory(createDefaultEditorState())
  assert.ok(draft?.sport === 'running')
  const run = { ...draft, id: 'a', date: '2026-12-02' } as Extract<SportActivity, { sport: 'running' }>
  const similar = { ...run, id: 'b', date: '2026-11-27', durationSeconds: 2400, metrics: { ...run.metrics, distanceMeters: 9000, paceSecondsPerKm: 2400 / 9 } }
  const differentBasis = { ...run, id: 'c', source: 'fit' as const, metrics: { ...run.metrics, timeBasis: 'timer' as const } }
  const differentDistance = { ...run, id: 'd', metrics: { ...run.metrics, distanceMeters: 5000 } }
  const stats = enduranceEvolution([run, similar, differentBasis, differentDistance])
  assert.deepEqual(stats.comparable.map(item => item.id), ['a', 'b'])
  assert.equal(stats.pace, (3280 + 2400) / 19)
  assert.equal(stats.distance, 34000)
  assert.deepEqual(weeklyFrequency([run, similar]), [{ date: '2026-11-23', count: 1 }, { date: '2026-11-30', count: 1 }])
})

test('6B evolução da musculação mantém unidades e repetições separadas da carga', () => {
  const activity: Extract<SportActivity, { sport: 'strength' }> = {
    id: 's', sport: 'strength', source: 'manual', title: 'Treino', date: '2026-11-28', durationSeconds: null,
    metrics: { exercises: [
      { name: 'Supino', unit: 'kg', primary: 'chest', secondary: [], sets: [{ reps: '5', load: '23,5' }, { reps: '4', load: '' }] },
      { name: 'Supino', unit: 'lb', primary: 'chest', secondary: [], sets: [{ reps: '8', load: '40' }] },
    ] },
  }
  const stats = exerciseEvolution([activity])
  assert.deepEqual(stats.get('supino:kg')?.records[0], { date: activity.date, id: 's', load: 23.5, reps: 9 })
  assert.equal(stats.get('supino:lb')?.records[0].load, 40)
})

test('6B cópia local preserva revisões na conta, resolve nomes e evita duplicatas', () => {
  const style = captureModelStyle(createDefaultEditorState(), 'feed')
  const different = { ...style, format: 'story' as const }
  const cloud = [{ id: 'same', name: 'Estilo', style }]
  const local = [{ id: 'same', name: 'Versão antiga', style: different }, { id: 'duplicate', name: 'estilo', style }, { id: 'new', name: 'Estilo', style: different }]
  const plan = planModelImport(local, cloud)
  assert.deepEqual(plan.additions.map(({ id, name }) => [id, name]), [['new', 'Estilo (local)']])
  assert.equal(plan.skipped, 2)
  assert.equal(plan.renamed, 1)
  assert.deepEqual(planModelImport(local, [...cloud, ...plan.additions]).additions, [])
  assert.equal(local[2].name, 'Estilo')
})

test('6B cliente só aceita publishable ou JWT com papel anon', () => {
  const jwt = (role: string) => 'header.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature'
  assert.ok(isPublicBrowserKey('sb_publishable_exemplo-local'))
  assert.ok(isPublicBrowserKey(jwt('anon')))
  assert.equal(isPublicBrowserKey(jwt('service_role')), false)
  assert.equal(isPublicBrowserKey('sb_secret_exemplo-local'), false)
})
