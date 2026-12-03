import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createExportSvg } from './export-engine.ts'
import { applyReadyModel, readyModels, type ReadyModel } from './ready-models.ts'
import { createDefaultEditorState } from './studio-config.ts'
import type { StickerData } from './sticker-data.ts'

const state = createDefaultEditorState()
const data: StickerData = { title: 'Minha corrida', metrics: [
  { key: 'distance', label: 'Distância', value: '5,00', unit: 'km' },
  { key: 'pace', label: 'Ritmo', value: '4:30', unit: 'min/km' },
] }

test('5C biblioteca: seis estilos mantêm a edição atual e exportam SVG', () => {
  const layouts = new Set()
  for (const key of Object.keys(readyModels) as ReadyModel[]) {
    const next = applyReadyModel(state, key, ['distance', 'pace'])
    assert.equal(next.activity, state.activity)
    assert.equal(next.provenance, state.provenance)
    assert.equal(next.routeAppearance.privacyTrimMeters, state.routeAppearance.privacyTrimMeters)
    assert.equal(next.appearance.visibility.heartRate, false)
    const svg = createExportSvg(data, next.appearance, 'feed').svg
    assert.match(svg, new RegExp(`data-ready-model="${key}"`))
    if (key !== 'intervals') assert.match(svg, /5,00/)
    if (key !== 'intervals') layouts.add(svg.replace(/data-ready-model="[^"]+"/, ''))
    if (key === 'route') assert.doesNotMatch(svg, /data-route|M-35 141/)
  }
  assert.equal(layouts.size, 5)
})
