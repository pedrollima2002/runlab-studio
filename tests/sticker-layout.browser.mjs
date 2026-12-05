import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'
import { createServer } from 'vite'
import { readyModels } from '../src/ready-models.ts'

const widths = [360, 390, 768, 1280]
const formats = ['story', 'feed', 'transparent']
const names = Object.keys(readyModels)
const mode = process.argv.includes('--video')
const metrics = {
  running: [
    ['distance', 'Distância', '250,75', 'km'], ['duration', 'Tempo de cronômetro', '12:35:48', ''],
    ['pace', 'Ritmo médio', '4:25', 'min/km'], ['heartRate', 'FC média', '124', 'bpm'], ['elevation', 'Subida acumulada', '1.250', 'm'],
  ],
  cycling: [
    ['distance', 'Distância', '23,89', 'km'], ['duration', 'Tempo de cronômetro', '1:14:27', ''],
    ['speed', 'Velocidade média', '19,25', 'km/h'], ['heartRate', 'FC média', '124', 'bpm'], ['elevation', 'Subida acumulada', '195', 'm'],
  ],
  strength: [
    ['exercises', 'Exercícios', '30', ''], ['sets', 'Séries', '600', ''], ['duration', 'Duração', '12:35:48', ''],
  ],
}
const titles = {
  running: ['Corrida matinal de recuperação', 'Treino intervalado de velocidade'],
  cycling: ['Caricé ↔ Goiana', 'Ciclismo de longa distância'],
  strength: ['Treino completo de membros inferiores', 'Treino de peito, ombros e tríceps'],
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const address = server.httpServer.address()
const url = `http://127.0.0.1:${address.port}`
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  for (const width of widths) {
    const page = await browser.newPage({ ...(width < 768 ? devices['Galaxy S9+'] : {}), viewport: { width, height: 900 } })
    page.on('dialog', dialog => dialog.accept())
    await page.goto(url + '/estudio')
    await page.getByRole('heading', { name: 'Estúdio de figurinhas' }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    for (const sport of Object.keys(metrics)) {
      for (const preset of [...names, null]) {
        if (preset === 'route' && sport === 'strength' || preset === 'intervals' && sport !== 'running') continue
        for (const format of formats) {
          const key = `${width}px/${sport}/${preset ?? 'template'}/${format}`
          const result = await page.evaluate(async input => {
            const { preset, format, sport, metrics, titles, width, mode } = input
            const { createExportSvg, renderExport } = await import('/src/export-engine.ts')
            const { createDefaultEditorState, metricIsVisible } = await import('/src/studio-config.ts')
            const { readyAppearance } = await import('/src/ready-models.ts')
            const { defaultCharacter } = await import('/src/character.ts')
            const { muscles } = await import('/src/sports.ts')
            const { renderVideo, videoMimeType } = await import('/src/video-export.ts')
            const errors = []
            const layout = (svg, node) => {
              const { x, y, width, height } = node.getBBox()
              const matrix = svg.getCTM().inverse().multiply(node.getCTM())
              const corners = [new DOMPoint(x, y), new DOMPoint(x + width, y), new DOMPoint(x, y + height), new DOMPoint(x + width, y + height)]
                .map(point => point.matrixTransform(matrix))
              return [Math.min(...corners.map(point => point.x)), Math.min(...corners.map(point => point.y)),
                Math.max(...corners.map(point => point.x)), Math.max(...corners.map(point => point.y))]
            }
            const intersects = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1.5
              && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1.5
            const contained = (outer, inner, padding) => inner[0] + 1.5 >= outer[0] + padding && inner[1] + 1.5 >= outer[1] + padding
              && inner[2] - 1.5 <= outer[2] - padding && inner[3] - 1.5 <= outer[3] - padding
            const stage = document.createElement('div')
            stage.style.cssText = `position:fixed;top:0;left:0;z-index:99;width:${Math.min(425, width - 32)}px;background:#0b0f14`
            document.body.append(stage)
            await document.fonts.ready
            let png = 0
            let video = '—'
            const all = metrics.map(([key, label, value, unit]) => ({ key, label, value, unit }))
            const { appearance: original, routeAppearance } = createDefaultEditorState()
            const layoutOptions = ['centered', 'left', 'featured']
            const templateOptions = ['Performance', 'Clean', 'Minimal']
            const matrix = [
              { name: 'referência', metrics: all, title: titles[0], date: '12/12/2026' },
              { name: 'um ausente', metrics: all.filter(item => item.key !== 'heartRate' && item.key !== 'sets'), title: titles[1], date: '12/12/2026' },
              { name: 'vários ausentes', metrics: [all[0]], title: 'W'.repeat(48) },
              { name: 'valores grandes', metrics: all.map(item => ({ ...item, value: item.key === 'sets' ? '600' : item.key === 'duration'
                ? '12:35:48' : item.key === 'distance' ? '250,75' : item.key === 'elevation' ? '1.250'
                  : item.value })), title: titles[1], date: '12/12/2026' },
            ]
            try {
              for (const [index, variant] of matrix.entries()) {
                const style = { ...original, layout: layoutOptions[index % 3], muscleMap: index !== 2 }
                const available = variant.metrics.map(item => item.key)
                const appearance = preset ? readyAppearance(style, preset, available)
                  : { ...style, template: templateOptions[index % 3], textColor: index === 1 ? 'dark' : 'light' }
                const fileRoute = sport !== 'strength' && index !== 2 ? {
                  drawing: { paths: ['M12 30 L63 150 L131 15 L238 165'], start: { x: 12, y: 30 }, end: { x: 238, y: 165 } },
                  appearance: index < 3 ? routeAppearance : { ...routeAppearance, scale: 1.6, offsetY: 80, offsetX: -80, thickness: 12 },
                } : null
                const data = {
                  title: variant.title, date: variant.date,
                  metrics: variant.metrics.filter(item => metricIsVisible(appearance, item.key)),
                  character: { ...defaultCharacter, color: '#00ffee', kind: { running: 'run', cycling: 'bike', strength: 'lift' }[sport],
                    ...(sport === 'strength' ? { y: .46 } : {}) },
                  ...(sport === 'strength' ? { muscleGroups: muscles } : { route: fileRoute }),
                  ...(preset === 'intervals' ? { shots: Array.from({ length: [10,20,1,15][index] }, (_, i) =>
                    ({ meters: 200 + 70 * i, seconds: 95 + i * 29, corrected: false })) } : {}),
                }
                // Unapplied templates use the same metric blocks. Default animation positioning is audited on the ready models.
                if (!preset) data.character = null
                const plan = createExportSvg(data, appearance, format)
                stage.innerHTML = plan.svg
                const svg = stage.firstElementChild
                svg.style.cssText = 'width:100%;height:auto;display:block'
                const boxes = [...svg.querySelectorAll('text')].map(node => ({ node, text: node.textContent, box: layout(svg, node) }))
                const limits = [0, 0, plan.width, plan.height]
                for (const [i, item] of boxes.entries()) {
                  if (!contained(limits, item.box, 15)) errors.push(`${variant.name}: fora da margem “${item.text}” ${item.box}`)
                  const cell = item.node.closest('[data-cell]')
                  if (cell) {
                    const [x, y, width, height] = cell.dataset.cell.split(' ').map(Number)
                    if (!contained([x, y, x + width, y + height], item.box, 4)) errors.push(`${variant.name}: fora da célula “${item.text}” ${item.box}`)
                  }
                  for (const next of boxes.slice(i + 1)) if (intersects(item.box, next.box)) errors.push(`${variant.name}: “${item.text}” sobre “${next.text}”`)
                  for (const art of svg.querySelectorAll('[data-route],[data-muscle-map],[data-character],[data-shot] > rect')) {
                    if (!art.contains(item.node) && intersects(item.box, layout(svg, art))) errors.push(`${variant.name}: “${item.text}” sobre elemento ${art.tagName}`)
                  }
                }
                const title = [...svg.querySelectorAll('[data-role="title"]')].map(node => node.textContent).join('').replace(/\s/g, '')
                if (title !== variant.title.replace(/\s/g, '')) errors.push(`${variant.name}: título alterado`)
                if (preset !== 'intervals') {
                  const rendered = [...svg.querySelectorAll('[data-metric]')]
                  if (rendered.length !== data.metrics.length) errors.push(`${variant.name}: total de métricas mudou`)
                  for (const metric of data.metrics) {
                    const cell = rendered.find(element => element.dataset.metric === metric.key)
                    const label = [...(cell?.querySelectorAll('[data-role="metric-label"]') ?? [])].map(node => node.textContent).join(' ').replace(/\s/g, '')
                    if (label !== metric.label.replace(/\s/g, '') || cell?.querySelector('[data-role="metric-value"]')?.textContent !== metric.value
                      || (cell?.querySelector('[data-role="metric-unit"]')?.textContent ?? '') !== metric.unit) errors.push(`${variant.name}: conteúdo de ${metric.key} alterado`)
                  }
                }

                if (width === 390 && preset && index === 0) {
                  const load = async blob => {
                    const url = URL.createObjectURL(blob)
                    const image = new Image()
                    try { image.src = url; await image.decode(); return image } finally { URL.revokeObjectURL(url) }
                  }
                  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
                  const { width: w, height: h } = plan
                  context.canvas.width = w; context.canvas.height = h
                  const reference = await load(new Blob([plan.svg], { type: 'image/svg+xml' }))
                  context.drawImage(reference, 0, 0)
                  const ref = context.getImageData(0, 0, w, h)
                  let [left, top, right, bottom] = [0, 0, w - 1, h - 1]
                  if (format === 'transparent') {
                    ;[left, top, right, bottom] = [w, h, 0, 0]
                    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ref.data[(y * w + x) * 4 + 3]) {
                      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y)
                    }
                    left = Math.max(0, left - 32); top = Math.max(0, top - 32)
                    right = Math.min(w - 1, right + 32); bottom = Math.min(h - 1, bottom + 32)
                  }
                  const expected = context.getImageData(left, top, right - left + 1, bottom - top + 1)
                  const pngResult = await renderExport(data, appearance, format, '23,89')
                  const actualImage = await load(pngResult.blob)
                  context.canvas.width = pngResult.width; context.canvas.height = pngResult.height
                  context.drawImage(actualImage, 0, 0)
                  const actual = context.getImageData(0, 0, pngResult.width, pngResult.height)
                  const expectedPixels = new Uint32Array(expected.data.buffer)
                  if (actual.width !== expected.width || actual.height !== expected.height
                    || !new Uint32Array(actual.data.buffer).every((pixel, index) => pixel === expectedPixels[index])) {
                    errors.push('PNG diverge do SVG canônico')
                  }
                  png++

                  if (mode && format !== 'transparent') {
                    if (!videoMimeType()) throw new Error('O Chromium usado na matriz precisa suportar MediaRecorder H.264.')
                    const clip = await renderVideo(data, appearance, format, '23,89', undefined, { signal: new AbortController().signal, onProgress() {} })
                    const player = document.createElement('video')
                    const videoUrl = URL.createObjectURL(clip.blob)
                    try {
                      player.src = videoUrl
                      await new Promise((resolve, reject) => { player.onloadeddata = resolve; player.onerror = reject })
                      await new Promise(resolve => { player.onseeked = resolve; player.currentTime = 1 })
                      if (player.videoWidth !== w || player.videoHeight !== h) errors.push('Dimensões incorretas do MP4')
                      context.drawImage(player, 0, 0)
                      const frame = context.getImageData(0, 0, w, h).data
                      const areas = boxes.filter(item => item.node.getAttribute('data-role') !== null).map(item => item.box)
                      for (const [x1,y1,x2,y2] of areas) {
                        let total = 0
                        let sum = 0
                        for (let y = Math.floor(y1); y <= Math.ceil(y2); y++) for (let x = Math.floor(x1); x <= Math.ceil(x2); x++) {
                          const offset = (y * w + x) * 4
                          for (let channel = 0; channel < 3; channel++) sum += Math.abs(ref.data[offset + channel] - frame[offset + channel])
                          total += 3
                        }
                        if (sum / total > 12) errors.push(`Quadro MP4 diverge na região ${[x1,y1,x2,y2]}`)
                      }
                      const character = svg.querySelector('[data-character]')
                      if (character) {
                        const { e: x, f: y } = character.transform.baseVal.getItem(0).matrix
                        let visible = 0
                        let stray = 0
                        for (let index = 0; index < frame.length; index += 4) if (frame[index] < 65 && frame[index + 1] > 170 && frame[index + 2] > 160) {
                          const px = (index / 4) % w
                          const py = Math.floor(index / 4 / w)
                          if (px >= x - 3 && px <= x + data.character.size + 3 && py >= y - 3 && py <= y + data.character.size + 3) visible++
                          else stray++
                        }
                        if (visible < 100 || stray > 5) errors.push('Posição do personagem no MP4 diverge da prévia')
                      }
                      video = 'H.264 com posição conferida'
                    } finally {
                      player.removeAttribute('src'); player.load()
                      URL.revokeObjectURL(videoUrl)
                    }
                  }
                }
              }
            } finally { stage.remove() }
            return { errors, png, video, cases: matrix.length }
          }, { preset, format, sport, metrics: metrics[sport], titles: titles[sport], width, mode })
          assert.deepEqual(result.errors, [], key)
          console.log(`${key} | ${result.cases} casos | PNG ${result.png || '—'} | MP4 ${result.video}`)
        }
      }
    }
    if (!mode) {
      await page.getByRole('group', { name: 'Modalidade' }).getByRole('button', { name: 'Musculação' }).click()
      const exerciseNames = ['Desenvolvimento de ombros', 'Cadeira extensora', 'Puxada frontal na polia',
        'Elevação lateral com halteres', 'Agachamento livre']
      await page.getByLabel('Nome do treino').fill(titles.strength[0])
      for (const [index, name] of exerciseNames.entries()) {
        await page.getByRole('button', { name: 'Adicionar exercício personalizado' }).click()
        const exercise = page.locator('.strength-exercise').nth(index)
        await exercise.getByLabel('Nome do exercício').fill(name)
        await exercise.getByLabel('Série 1 · Repetições').fill('25')
        await exercise.getByLabel('Carga (kg)').fill('500')
      }
      await page.getByText('Desenvolvimento de ombros — 12.500 kg × repetições · 1 séries com carga', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.ok(await page.locator('aside .sticker-composition [data-muscle-map]').isVisible())
    }
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
