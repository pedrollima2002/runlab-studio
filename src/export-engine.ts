import { boundedText, metricArtwork, titleArtwork, type Area } from './sticker-layout.ts'
import { muscleArtwork } from './muscle-art.ts'
import { muscleNames } from './sports.ts'
import type { StickerData } from './sticker-data.ts'
import { characterForSticker, characterMarkup } from './character.ts'
import { layoutShots, shotStyleDefaults } from './interval-art.ts'
import { formatPace } from './pace.ts'
import { accentColors, textColors, type Appearance, type Template } from './studio-config.ts'
import { calculatePhotoPlacement, normalizePhotoAdjustments, type PhotoAdjustments } from './photo.ts'

export type CompositionAppearance = Pick<Appearance, 'template' | 'accentColor' | 'textColor' | 'layout' | 'mode' | 'preset' | 'shots' | 'muscleMap'>

export const exportFormats = ['transparent', 'story', 'feed'] as const
export type ExportFormat = typeof exportFormats[number]

export const exportFormatDetails: Record<ExportFormat, {
  label: string
  description: string
  width: number
  height: number
}> = {
  transparent: {
    label: 'PNG transparente',
    description: 'Fundo transparente e área ajustada ao conteúdo',
    width: 1080,
    height: 1350,
  },
  story: {
    label: 'Story',
    description: '1080 × 1920 px · proporção 9:16',
    width: 1080,
    height: 1920,
  },
  feed: {
    label: 'Feed',
    description: '1080 × 1350 px · proporção 4:5',
    width: 1080,
    height: 1350,
  },
}

export type ExportResult = {
  blob: Blob
  width: number
  height: number
  filename: string
}

type SvgPlan = {
  width: number
  height: number
  svg: string
}

export type PhotoComposition = {
  source: CanvasImageSource
  width: number
  height: number
  adjustments: PhotoAdjustments
}

export function buildExportFilename(distance: string, format: ExportFormat): string {
  const normalizedDistance = distance
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(',', '-')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'corrida'
  return `runlab-${normalizedDistance}km-${format}.png`
}

function brand(x: number, y: number, color: string, accent: string, anchor = 'start'): string {
  const iconX = anchor === 'end' ? x - 220 : x
  const textX = anchor === 'end' ? x : x + 46
  return `<g aria-label="RUNLAB" data-brand-icon="activity"><g transform="translate(${iconX} ${y - 38}) scale(1.7)" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></g><text x="${textX}" y="${y}" fill="${color}" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="900" letter-spacing="5" text-anchor="${anchor}">RUNLAB</text></g>`
}

function courseArt(x: number, y: number, width: number, height: number, accent: string, route: StickerData['route']): string {
  if (route === null) return ''
  if (route) {
    const { drawing, appearance } = route
    if (!appearance.visible || drawing.paths.length === 0) return ''
    const bleed = appearance.showMarkers ? 4 * appearance.thickness : appearance.thickness
    const scale = Math.min(
      width / 250, height / 180,
      width / ((250 + bleed) * appearance.scale + 2 * Math.abs(appearance.offsetX)),
      height / ((180 + bleed) * appearance.scale + 2 * Math.abs(appearance.offsetY)),
    )
    const left = x + (width - 250 * scale) / 2
    const top = y + (height - 180 * scale) / 2
    const transform = `translate(${left} ${top}) scale(${scale}) translate(${appearance.offsetX} ${appearance.offsetY}) translate(125 90) scale(${appearance.scale}) translate(-125 -90)`
    const paths = drawing.paths.map((path) => `<path d="${path}"/>`).join('')
    const markers = appearance.showMarkers
      ? `<circle data-route-marker="start" cx="${drawing.start.x}" cy="${drawing.start.y}" r="${appearance.thickness * 1.5}" fill="${appearance.color}" stroke="none"/><circle data-route-marker="end" cx="${drawing.end.x}" cy="${drawing.end.y}" r="${appearance.thickness * 1.8}" fill="none" stroke="${appearance.color}" stroke-width="${Math.max(1.5, appearance.thickness / 2)}"/>`
      : ''
    return `<g data-route="real" transform="${transform}" fill="none" stroke="${appearance.color}" stroke-width="${appearance.thickness}" stroke-linecap="round" stroke-linejoin="round">${paths}${markers}</g>`
  }
  const scaleX = width / 250
  const scaleY = height / 180
  return `<g transform="translate(${x} ${y}) scale(${scaleX} ${scaleY})" fill="none" stroke="${accent}" stroke-linecap="round" stroke-linejoin="round"><path d="M-35 141 25 115 51 124 70 100 109 91 129 59 170 65 186 43 216 52 260 17 M-23 170 39 140 65 147 88 122 130 111 150 83 182 88 203 69 224 78 269 48 M-45 114 11 89 35 100 55 77 93 70 113 36 155 41 171 18 209 25 245 -4" opacity=".24" stroke-width="1.5"/><path d="m27 125 31-18 24 9 17-28 39-11 13-29 29 4 17 19 27-25" stroke-width="3.5"/><circle cx="27" cy="125" r="5" fill="${accent}" stroke="none"/><circle cx="224" cy="46" r="6" fill="${accent}" stroke="none"/></g>`
}

function background(template: Template, width: number, height: number, accent: string): string {
  if (template === 'Clean') return `<rect width="${width}" height="${height}" fill="url(#clean-bg)"/>`
  return `<rect width="${width}" height="${height}" fill="url(#dark-bg)"/><circle cx="${width * .92}" cy="${height * .30}" r="${width * .55}" fill="${accent}" opacity=".12"/>`
}

function readyArtwork(data: StickerData, appearance: CompositionAppearance, width: number, height: number, color: string, accent: string): string {
  const preset = appearance.preset
  if (preset === 'intervals') return shotArtwork(data, appearance, width, height, color, accent)
  const margin = 86
  const middle = width / 2
  const inner = width - 2 * margin
  const top = height * .16
  const title = (y: number, align: 'start' | 'middle') => titleArtwork(data.title, { x: margin, y, width: inner, height: 153 },
    { size: 60, color }, align)
  const header = brand(margin, top, color, accent) + title(top + 34, 'start')
    + (data.date ? boundedText(data.date, margin, top + 206, inner, { size: 29, color, opacity: .75, role: 'date' }) : '')
  const grid = (y: number, items = data.metrics, columns = items.length === 4 ? 2 : 3) =>
    metricArtwork(items, { x: margin, y, width: inner, height: height - y - 50 }, {
      color, accent, columns, align: 'middle', valueSize: 48, rowHeight: 126,
    })

  if (preset === 'route') {
    const metricsY = height * (data.metrics.length > 3 ? .73 : .79)
    const routeY = Math.max(height * .35, top + 230)
    const real = data.route ? courseArt(margin, routeY, inner, metricsY - routeY - 22, accent, data.route) : ''
    return header + real + grid(metricsY)
  }
  if (preset === 'minimal') {
    return brand(middle, height * .36, color, accent, 'end')
      + title(height * .435, 'middle')
      + `<path d="M${middle - 72} ${height * .59} h144" stroke="${accent}" stroke-width="5"/>`
      + grid(height * .635)
  }
  if (preset === 'complete') {
    const y = height * .38
    return header + metricArtwork(data.metrics, { x: margin, y, width: inner, height: height - y - 50 }, {
      color, accent, columns: 1, align: 'start', valueSize: 47, rowHeight: 105, divider: 'horizontal', bottomDivider: true,
    })
  }

  const preferred = preset === 'performance' ? (data.metrics.some(metric => metric.key === 'speed') ? 'speed' : 'pace') : 'distance'
  const featured = data.metrics.find(item => item.key === preferred) ?? data.metrics[0]
  const others = data.metrics.filter(item => item !== featured)
  const cardY = height * .44
  const spotlight = (area: Area, valueSize: number, align: 'start' | 'middle') => featured
    ? metricArtwork([featured], area, { color, accent, columns: 1, align, valueSize, rowHeight: area.height }) : ''
  if (!featured) return header
  if (preset === 'performance') {
    return header
      + `<rect x="${margin}" y="${cardY}" width="${inner}" height="240" rx="30" fill="${accent}" opacity=".14"/><path d="M${margin + 30} ${cardY + 218} h240" stroke="${accent}" stroke-width="7"/>`
      + spotlight({ x: margin + 24, y: cardY + 14, width: inner - 48, height: 192 }, 111, 'start')
      + grid(Math.max(height * .70, cardY + 264), others)
  }
  return header + spotlight({ x: margin, y: cardY + 10, width: inner, height: height * .23 - 18 }, 146, 'middle')
    + `<path d="M${margin} ${height * .68} H${width - margin}" stroke="${accent}" stroke-width="6"/>`
    + grid(height * .72, others)
}

function shotArtwork(data: StickerData, appearance: CompositionAppearance, width: number, height: number, color: string, accent: string) {
  const style = appearance.shots ?? shotStyleDefaults
  const layout = layoutShots(data.shots ?? [], data.shotPage)
  const left = 70
  const right = width - left
  const text = (value: string, x: number, y: number, size: number, width: number, anchor: 'start' | 'middle' | 'end' = 'start', weight = 600) =>
    boundedText(value, x, y, width, { size, color, anchor, weight })
  const info = [`${layout.count} ${layout.count === 1 ? 'tiro' : 'tiros'}`, data.date,
    layout.pages > 1 ? `Página ${layout.page + 1}/${layout.pages}` : null].filter(Boolean).join(' · ')
  const header = brand(left, 106, color, accent)
    + titleArtwork(data.title, { x: left, y: 124, width: width - left * 2 - 180, height: 110 }, { size: 52, color })
    + text(info, left, 274, 30, 570)
  if (!layout.count) return header + text('Selecione tiros em Análises para gerar o gráfico.', left, height * .48, 32, right - left)
  const top = height * .25
  const bottom = height * (style.summary ? .88 : .94)
  const step = Math.min(style.detail ? 98 : 70, (bottom - top) / layout.rows.length)
  const size = Math.min(style.detail ? 40 : 33, step * .75)
  const barStart = left + 100
  const barWidth = right - barStart - (style.distances ? 342 : 199)
  const rows = layout.rows.map((shot, index) => {
    const center = top + step * (index + .5)
    const baseline = center + size * .34
    const thickness = step * (style.detail ? .45 : .31)
    return `<g data-shot="${shot.index + 1}"${shot.corrected ? ' data-corrected="true"' : ''}>`
      + text(shot.label, left, baseline, size, 87)
      + `<rect x="${barStart}" y="${center - thickness / 2}" width="${barWidth}" height="${thickness}" fill="${color}" opacity=".14" rx="${thickness / 2}"/><rect data-shot-bar="" x="${barStart}" y="${center - thickness / 2}" width="${(barWidth * shot.fraction).toFixed(6)}" height="${thickness}" fill="${accent}" rx="${thickness / 2}"/>`
      + (style.distances ? text(`${Math.round(shot.meters!)} m`, right - 174, baseline, size * .85, 151, 'end') : '')
      + text(`${shot.pace}/km`, right, baseline, size, 161, 'end', 750) + '</g>'
  }).join('')
  const footerY = height * .932
  const footer = style.summary
    ? `<path d="M${left} ${footerY - 37} H${right}" stroke="${accent}" opacity=".65"/>`
      + text(`${(layout.meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`, left, footerY + 17, 39, 285)
      + text(formatPace(Math.round(layout.seconds)), width / 2, footerY + 17, 39, 285, 'middle')
      + text(`${formatPace(Math.round(layout.pace!))}/km`, right, footerY + 17, 39, 285, 'end')
    : ''
  return header + rows + footer
    + (layout.omitted ? text(`${layout.omitted} sem dados suficientes`, right, 274, 25, 315, 'end') : '')
}

export function createExportSvg(
  data: StickerData,
  appearance: CompositionAppearance,
  format: ExportFormat,
  options: { hasPhoto?: boolean } = {},
): SvgPlan {
  const { width, height } = exportFormatDetails[format]
  const transparent = format === 'transparent'
  const compact = format !== 'story'
  const accent = accentColors[appearance.accentColor].value
  const color = textColors[appearance.textColor].value
  const template = appearance.template
  const margin = compact ? 82 : 96
  const defs = `<defs><linearGradient id="dark-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#252d39"/><stop offset=".72" stop-color="#0b0e13"/></linearGradient><linearGradient id="clean-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffaf2"/><stop offset="1" stop-color="#e9dfd1"/></linearGradient></defs>`
  const shotBackground = appearance.preset === 'intervals' ? appearance.shots?.background : undefined
  const bg = transparent || options.hasPhoto ? ''
    : shotBackground === 'ink' || shotBackground === 'paper'
      ? `<rect width="${width}" height="${height}" fill="${shotBackground === 'ink' ? '#0b0e13' : '#fffaf2'}"/>`
      : background(template, width, height, accent)
  let content = ''

  const inner = width - margin * 2
  const mainTitle = (x: number, y: number, textWidth: number, size: number, centered = false) =>
    titleArtwork(data.title, { x, y, width: textWidth, height: size * 2.45 }, { size, color }, centered ? 'middle' : 'start')
  const date = (x: number, y: number, centered = false) => data.date
    ? boundedText(data.date, x, y, 400, { size: 29, color, opacity: .72, anchor: centered ? 'middle' : 'start', role: 'date' }) : ''
  const metrics = (x: number, y: number, bottom: number, metricWidth: number, strength = false) => {
    const minimal = template === 'Minimal'
    const clean = template === 'Clean'
    const centered = appearance.layout === 'centered'
    const height = bottom - y
    return metricArtwork(data.metrics, { x, y, width: metricWidth, height }, {
      color, accent, columns: clean && !strength ? 1 : 2,
      align: clean ? 'start' : centered ? 'middle' : 'start',
      rowHeight: clean ? 104 : 147,
      valueSize: clean ? 48 : compact ? 49 : 57,
      divider: clean || (minimal && centered) || (template === 'Performance' && appearance.layout === 'featured') ? 'horizontal' : minimal ? 'vertical' : undefined,
      bottomDivider: clean,
      units: clean ? 'inline' : 'stack',
      featured: !strength && !clean && (minimal || appearance.layout === 'featured'),
      highlightDistance: template === 'Performance',
    })
  }

  if (data.muscleGroups) {
    const titleY = compact ? 160 : 284
    const mapY = compact ? 396 : 615
    const mapScale = compact ? 2.02 : 2.78
    const muscleLabels = data.muscleGroups.map(group => muscleNames[group])
    const map = appearance.muscleMap === false
      ? muscleLabels.slice().reduce<string[][]>((rows, label, index) => {
        if (index % 3 === 0) rows.push([])
        rows.at(-1)!.push(label)
        return rows
      }, []).map((row, index) => boundedText(row.join(' · '), width / 2, mapY + index * 43, inner - 200, { size: 31, color, anchor: 'middle' })).join('')
      : muscleArtwork(data.muscleGroups, accent, color, width / 2 - 105 * mapScale, mapY, mapScale)
    content = `<g data-sport="strength">${brand(margin, compact ? 100 : 170, color, accent)}${mainTitle(margin, titleY, inner, compact ? 62 : 72)}${date(margin, titleY + (compact ? 178 : 199))}${map}${metrics(margin, compact ? 1025 : 1440, height - 66, inner, true)}</g>`
    if (appearance.preset) content = `<g data-ready-model="${appearance.preset}">${content}</g>`
  } else if (appearance.preset) {
    content = `<g data-ready-model="${appearance.preset}">${readyArtwork(data, appearance, width, height, color, accent)}</g>`
  } else if (template === 'Minimal') {
    const centered = appearance.layout === 'centered'
    const titleY = compact ? 240 : 485
    const courseY = compact ? 455 : 740
    const metricsY = compact ? 650 : 1000
    content = brand(margin, compact ? 125 : 270, color, accent)
      + mainTitle(margin, titleY, inner, compact ? 67 : 76, centered)
      + date(centered ? width / 2 : margin, courseY - 15, centered)
      + courseArt(margin, courseY, inner, metricsY - courseY - 16, accent, data.route)
      + metrics(margin, metricsY, height - (compact ? 120 : 242), inner)
      + `<rect x="${margin}" y="${height - (compact ? 95 : 220)}" width="180" height="12" rx="6" fill="${accent}"/>`
  } else if (template === 'Clean') {
    const courseY = compact ? 340 : 540
    const metricsY = compact ? 635 : 1065
    content = mainTitle(margin, compact ? 155 : 256, inner, compact ? 61 : 70)
      + date(margin, courseY - 13)
      + `<text x="${width - margin}" y="${compact ? 125 : 230}" fill="${accent}" font-family="Arial,sans-serif" font-size="27" font-weight="900" letter-spacing="5" text-anchor="end">RUNLAB</text>`
      + courseArt(margin, courseY, inner, metricsY - courseY - 25, accent, data.route)
      + metrics(margin, metricsY, height - (compact ? 119 : 282), inner)
      + brand(width - margin, height - (compact ? 72 : 240), color, accent, 'end')
  } else {
    const courseY = compact ? 180 : 330
    const panelY = compact ? 479 : 835
    const metricsY = panelY + (compact ? 218 : 255)
    content = brand(margin, compact ? 115 : 270, color, accent)
      + courseArt(margin, courseY, inner, panelY - courseY - 25, accent, data.route)
      + `<path d="M${margin} ${panelY} V${height - (compact ? margin : 220)}" stroke="${accent}" stroke-width="9"/>`
      + mainTitle(margin + 40, panelY, inner - 60, compact ? 60 : 68)
      + date(margin + 40, metricsY - 21)
      + metrics(margin + 30, metricsY, height - (compact ? margin : 200), inner - 46)
  }
  const character = characterForSticker(data.character, Boolean(appearance.preset), Boolean(data.muscleGroups), data.characterPositionExplicit)

  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${bg}${content}${characterMarkup(character, width, height)}</svg>`,
  }
}

function drawPhotoComposition(
  context: CanvasRenderingContext2D,
  photo: PhotoComposition,
  width: number,
  height: number,
  template: Template,
): void {
  const adjustments = normalizePhotoAdjustments(photo.adjustments)
  const placement = calculatePhotoPlacement(photo.width, photo.height, width, height, adjustments)
  context.fillStyle = '#0b0e13'
  context.fillRect(0, 0, width, height)
  context.drawImage(photo.source, placement.left, placement.top, placement.width, placement.height)

  if (adjustments.darkness > 0) {
    context.fillStyle = `rgba(0, 0, 0, ${adjustments.darkness})`
    context.fillRect(0, 0, width, height)
  }

  const gradient = context.createLinearGradient(0, 0, 0, height)
  if (template === 'Clean') {
    gradient.addColorStop(0, `rgba(255, 250, 242, ${adjustments.gradient * .86})`)
    gradient.addColorStop(.48, `rgba(255, 250, 242, ${adjustments.gradient * .18})`)
    gradient.addColorStop(1, `rgba(255, 250, 242, ${adjustments.gradient * .78})`)
  } else {
    gradient.addColorStop(0, `rgba(11, 14, 19, ${adjustments.gradient * .25})`)
    gradient.addColorStop(.42, 'rgba(11, 14, 19, 0)')
    gradient.addColorStop(1, `rgba(11, 14, 19, ${adjustments.gradient})`)
  }
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('O navegador não conseguiu codificar a imagem PNG.')), 'image/png', 1)
  })
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não foi possível preparar a composição para exportação.'))
    }
    image.src = url
  })
}

function cropTransparentCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const context = source.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas 2D indisponível neste navegador.')
  const pixels = context.getImageData(0, 0, source.width, source.height).data
  let left = source.width
  let top = source.height
  let right = -1
  let bottom = -1

  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      if (pixels[(y * source.width + x) * 4 + 3] === 0) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < left || bottom < top) throw new Error('A composição não possui conteúdo visível para exportar.')

  const padding = 32
  left = Math.max(0, left - padding)
  top = Math.max(0, top - padding)
  right = Math.min(source.width - 1, right + padding)
  bottom = Math.min(source.height - 1, bottom + padding)
  const cropped = document.createElement('canvas')
  cropped.width = right - left + 1
  cropped.height = bottom - top + 1
  cropped.getContext('2d')?.drawImage(source, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height)
  return cropped
}

export async function renderComposition(
  data: StickerData,
  appearance: Appearance,
  format: ExportFormat,
  photo?: PhotoComposition,
): Promise<HTMLCanvasElement> {
  if (!document.createElement('canvas').getContext) throw new Error('Exportação por Canvas não é suportada neste navegador.')
  await document.fonts?.ready
  const includesPhoto = Boolean(photo && format !== 'transparent')
  const plan = createExportSvg(data, appearance, format, { hasPhoto: includesPhoto })
  const image = await loadSvg(plan.svg)
  const canvas = document.createElement('canvas')
  canvas.width = plan.width
  canvas.height = plan.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D indisponível neste navegador.')
  if (photo && includesPhoto) drawPhotoComposition(context, photo, plan.width, plan.height, appearance.template)
  context.drawImage(image, 0, 0, plan.width, plan.height)
  return canvas
}

export async function renderExport(
  data: StickerData,
  appearance: Appearance,
  format: ExportFormat,
  distance: string,
  photo?: PhotoComposition,
): Promise<ExportResult> {
  const canvas = await renderComposition(data, appearance, format, photo)
  const output = format === 'transparent' ? cropTransparentCanvas(canvas) : canvas
  const blob = await canvasToBlob(output)
  if (blob.type !== 'image/png' || blob.size < 1_000) throw new Error('O arquivo PNG gerado é inválido ou está vazio.')
  const layout = appearance.preset === 'intervals' ? layoutShots(data.shots ?? [], data.shotPage) : null
  const filename = buildExportFilename(distance, format)
  return { blob, width: output.width, height: output.height,
    filename: layout && layout.pages > 1 ? filename.replace(/\.png$/, `-pagina-${layout.page + 1}.png`) : filename }
}

export function downloadExport(result: ExportResult): void {
  const url = URL.createObjectURL(result.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = result.filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
