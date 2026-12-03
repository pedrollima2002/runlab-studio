import assert from 'node:assert/strict'
import { test } from 'node:test'
import { characterPlacement, defaultCharacter } from './character.ts'
import { moveCharacter } from './character-gesture.ts'
import { createDefaultEditorState, createEditorHistory, editorHistoryReducer } from './studio-config.ts'
import { applyModelStyle, captureModelStyle } from './studio-models.ts'

test('5C gestos: arraste mantém escala, pinça usa o ponto médio e respeita os limites', () => {
  for (const height of [1350, 1920]) {
    const base = { ...defaultCharacter, x: .4, y: .5, size: 120 }
    const { x, y } = characterPlacement(base, 1080, height)
    const a = { x: x + 20, y: y + 50 }
    const b = { x: x + 100, y: y + 50 }
    const drag = moveCharacter(base, [a], [{ x: a.x + 40, y: a.y - 50 }], 1080, height)
    assert.equal(drag.size, 120)
    assert.deepEqual(characterPlacement({ ...base, ...drag }, 1080, height), { x: x + 40, y: y - 50, scale: 1.2 })
    const pinch = moveCharacter(base, [a, b], [{ x: a.x - 20, y: a.y }, { x: b.x + 20, y: b.y }], 1080, height)
    assert.equal(pinch.size, 180)
    assert.equal(characterPlacement({ ...base, ...pinch }, 1080, height).x, x - 30)
    const small = moveCharacter(base, [a, b], [a, a], 1080, height)
    assert.equal(small.size, 72)
    const big = moveCharacter(base, [a, b], [a, { x: b.x + 1000, y: b.y }], 1080, height)
    assert.equal(big.size, 240)
    const edge = moveCharacter(base, [a], [{ x: -700, y: 9000 }], 1080, height)
    assert.deepEqual([edge.x, edge.y], [0, 1])
  }
})

test('5C gestos: atualizações em grupo alteram apenas o personagem e persistem no estilo', () => {
  const initial = { ...createDefaultEditorState(), character: defaultCharacter }
  let history = createEditorHistory(initial)
  history = editorHistoryReducer(history, { type: 'character-gesture', position: { x: .3, y: .4, size: 180 } })
  history = editorHistoryReducer(history, { type: 'character-gesture', position: { x: .2, y: .5, size: 200 } })
  assert.equal(history.past.length, 1)
  assert.equal(history.present.activity, initial.activity)
  assert.equal(history.present.routeAppearance, initial.routeAppearance)
  assert.equal(editorHistoryReducer(history, { type: 'undo' }).present.character, initial.character)
  const style = captureModelStyle(history.present, 'story')
  const applied = applyModelStyle(initial, { id: 'gesture', name: 'Posição', style }, ['distance'])
  assert.deepEqual(applied.character, history.present.character)
})
