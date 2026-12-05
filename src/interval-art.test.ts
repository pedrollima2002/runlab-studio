import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutShots, shotStyleDefaults } from './interval-art.ts'
import { createExportSvg } from './export-engine.ts'
import { createDefaultEditorState } from './studio-config.ts'
import { applyReadyModel } from './ready-models.ts'
import { captureModelStyle } from './studio-models.ts'

const shots = [{ meters: 400, seconds: 104, corrected: true }, { meters: 600, seconds: 150, corrected: false }, { meters: 800, seconds: 216, corrected: false }]
const appearance = applyReadyModel(createDefaultEditorState(), 'intervals', ['distance', 'duration', 'pace']).appearance

test('5C gráfico: ordena os tiros por seleção e compara velocidade, inclusive com distâncias diferentes', () => {
  const layout = layoutShots(shots)
  assert.deepEqual(layout.rows.map(row => [row.label, row.pace]), [['T1', '4:20'], ['T2', '4:10'], ['T3', '4:30']])
  assert.ok(layout.rows[1].fraction > layout.rows[0].fraction && layout.rows[0].fraction > layout.rows[2].fraction)
  assert.equal(layout.rows[0].corrected, true)
  assert.equal(layout.meters, 1800)
  assert.equal(layout.seconds, 470)
  assert.equal(layout.pace, 470_000 / 1800)
  assert.equal(layoutShots([...shots, { meters: null, corrected: false, seconds: 30 }]).omitted, 1)
})

test('5C gráfico: 1, 3, 6, 10, 15 e 20 tiros nos três formatos, com página extra sem corte', () => {
  for (const count of [1, 3, 6, 10, 15, 20]) for (const format of ['story', 'feed', 'transparent'] as const) {
    const { svg, height } = createExportSvg({ title: 'Intervalos & séries', metrics: [], shots: Array.from({ length: count }, () => shots[0]) },
      { ...appearance, shots: { ...shotStyleDefaults, distances: true, detail: true } }, format)
    assert.equal((svg.match(/data-shot="/g) ?? []).length, count)
    assert.match(svg, /4:20\/km/)
    assert.match(svg, /400 m/)
    assert.match(svg, /Intervalos &amp; séries/)
    for (const match of svg.matchAll(/data-shot-bar=""[^>]* y="([\d.]+)"[^>]* height="([\d.]+)"/g)) {
      assert.ok(+match[1] + +match[2] < height * .89)
    }
  }
  const many = [...Array.from({ length: 20 }, () => shots[0]), shots[1]]
  const page = layoutShots(many, 1)
  assert.equal(page.pages, 2)
  assert.equal(page.count, 21)
  assert.equal(page.rows[0].label, 'T21')
  assert.equal(page.rows[0].fraction, 1)
})

test('5C gráfico: modelo salvo transfere configurações visuais sem as repetições', () => {
  const state = { ...createDefaultEditorState(), appearance: { ...appearance, shots: { ...shotStyleDefaults, distances: true } } }
  const style = captureModelStyle(state, 'feed')
  assert.equal(style.appearance.preset, 'intervals')
  assert.equal(style.appearance.shots?.distances, true)
  assert.doesNotMatch(JSON.stringify(style), /intervalShots|secondsPerKm|corrected/)
})
