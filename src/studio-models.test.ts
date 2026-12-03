import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultCharacter } from './character.ts'
import { createDefaultEditorState, createEditorHistory, editorHistoryReducer, selectTemplate, serializeDraft } from './studio-config.ts'
import { applyModelStyle, captureModelStyle, MODELS_KEY, parseModels, readModels, writeModels, type SavedModel } from './studio-models.ts'

const state = createDefaultEditorState()
const model: SavedModel = { id: 'model-1', name: ' Meu estilo ', style: captureModelStyle({
  ...state,
  activity: { ...state.activity, title: 'Treino pessoal único' },
  appearance: { ...selectTemplate(state.appearance, 'Clean'), accentColor: 'green' },
  routeAppearance: { ...state.routeAppearance, offsetY: 43, privacyTrimMeters: 500 },
  character: { ...defaultCharacter, kind: 'bike', speed: 1.25 },
}, 'feed') }

test('5B T23–T24, T30–T33, T36, T38: armazenamento versionado apenas com estilo, separado de rascunhos', () => {
  const records = new Map([['runlab-studio:draft', serializeDraft(state)]])
  const storage = { getItem: (key: string) => records.get(key) ?? null, setItem: (key: string, value: string) => { records.set(key, value) } }
  writeModels(storage, [model])
  const [reloaded] = readModels(storage)
  assert.equal(reloaded.name, 'Meu estilo')
  assert.deepEqual(reloaded.style, model.style)
  assert.doesNotMatch(records.get(MODELS_KEY)!, /Treino pessoal único|latitude|longitude|privacyTrimMeters|provenance|data:image|paceSeconds/)
  assert.equal(records.get('runlab-studio:draft'), serializeDraft(state))
})

test('5B T25, T34–T35, T50: aplicar e desfazer preservam as métricas e a privacidade da edição atual', () => {
  const activity = { ...state.activity, distance: '2,3', duration: '12:30', heartRate: '', elevation: '', title: 'Nova atividade' }
  const current = { ...state, activity, routeAppearance: { ...state.routeAppearance, privacyTrimMeters: 200 as const } }
  const limited = { ...model, style: { ...model.style, appearance: {
    ...model.style.appearance, visibility: { distance: false, duration: false, pace: false, heartRate: true, elevation: false },
  } } }
  const applied = applyModelStyle(current, limited, ['distance', 'duration', 'pace'])
  assert.equal(applied.activity, activity)
  assert.equal(applied.provenance, current.provenance)
  assert.equal(applied.appearance.visibility.heartRate, false)
  assert.equal(applied.appearance.visibility.distance, true)
  assert.equal(applied.routeAppearance.privacyTrimMeters, 200)
  assert.equal(applied.routeAppearance.offsetY, 43)
  assert.equal(applied.preferredFormat, 'feed')
  const history = editorHistoryReducer(createEditorHistory(current), { type: 'update', next: applied })
  assert.deepEqual(editorHistoryReducer(history, { type: 'undo' }).present, current)
  const undone = editorHistoryReducer(history, { type: 'undo' })
  assert.deepEqual(editorHistoryReducer(undone, { type: 'redo' }).present, applied)
})

test('5B T37 ignora campos extras e rejeita versões, duplicações, valores inválidos e falha de armazenamento', () => {
  const raw = (entry: unknown, version = 1) => JSON.stringify({ version, models: [entry] })
  const [clean] = parseModels(raw({ ...model, activity: 'privado', style: { ...model.style, coordinates: [1, 1] } }))
  assert.ok(!('activity' in clean) && !('coordinates' in clean.style))
  assert.throws(() => parseModels(raw(model, 9)))
  assert.throws(() => parseModels(JSON.stringify({ version: 1, models: [model, model] })))
  assert.throws(() => parseModels(raw({ ...model, style: { ...model.style, character: { ...defaultCharacter, color: '"><svg>' } } })))
  assert.throws(() => writeModels({ setItem: () => { throw new DOMException('', 'QuotaExceededError') } }, [model]), { name: 'QuotaExceededError' })
})
