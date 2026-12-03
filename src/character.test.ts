import assert from 'node:assert/strict'
import { test } from 'node:test'
import { characterMarkup, characterPlacement, characterPose, clipDuration, defaultCharacter, isCharacter } from './character.ts'
import { createExportSvg } from './export-engine.ts'
import { createDefaultEditorState, parseDraft, serializeDraft } from './studio-config.ts'
import { looksLikeH264Mp4 } from './video-export.ts'

test('5A T01–T03 e T15: os três personagens mudam de pose e fecham o ciclo', () => {
  for (const kind of ['run', 'bike', 'lift'] as const) {
    assert.notDeepEqual(characterPose(kind, 0), characterPose(kind, .25))
    assert.deepEqual(characterPose(kind, 0), characterPose(kind, 1))
  }
  for (const speed of [.6, 1, 1.6]) {
    const seconds = clipDuration(speed)
    assert.ok(seconds >= 3 && seconds <= 4)
    assert.ok(Math.abs(seconds * speed - Math.round(seconds * speed)) < 1e-10)
  }
})

test('5A T04–T09: aparência, quadro PNG, ocultação e métricas', () => {
  const c = { ...defaultCharacter, color: '#aa2244', size: 200, x: 1, y: 0 }
  assert.deepEqual(characterPlacement(c, 1080, 1920), { x: 880, y: 0, scale: 2 })
  assert.match(characterMarkup(c, 1080, 1920), /stroke="#aa2244"/)
  assert.equal(characterMarkup({ ...c, visible: false }, 1080, 1920), '')
  assert.match(characterMarkup({ ...c, kind: 'bike' }, 1080, 1920), /data-character="bike"/)
  const state = createDefaultEditorState()
  const data = { title: 'Treino', metrics: [{ key: 'distance' as const, label: 'Distância', value: '10,00', unit: 'km' }] }
  for (const format of ['story', 'feed', 'transparent'] as const) {
    const plain = createExportSvg(data, state.appearance, format).svg
    const animated = createExportSvg({ ...data, character: c }, state.appearance, format).svg
    assert.equal(animated.replace(characterMarkup(c, 1080, format === 'story' ? 1920 : 1350), ''), plain)
  }
  assert.equal(isCharacter({ ...c, color: '"><script>' }), false)
  assert.deepEqual(parseDraft(serializeDraft({ ...state, character: c })), { ok: true, state: { ...state, character: c } })
})

test('5A recusa um WebM e um MP4 sem configuração AVC', async () => {
  assert.equal(await looksLikeH264Mp4(new Blob(['webmavcC'])), false)
  assert.equal(await looksLikeH264Mp4(new Blob(['0000ftypisom0000av01'])), false)
  assert.equal(await looksLikeH264Mp4(new Blob(['0000ftypisom0000avcC'])), true)
})
