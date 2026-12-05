import { muscleArtwork } from './muscle-art.ts'
import { muscleNames } from './sports.ts'
import type { StickerData, StickerMetric } from './sticker-data.ts'
import { characterMarkup } from './character.ts'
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

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character] ?? character)
}

export function wrapExportText(value: string, maximumCharacters = 24, maximumLines = 2): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['Sua corrida']

  const lines: string[] = []
  for (const word of words) {
    const current = lines.at(-1)
    if (!current) lines.push(word)
    else if (`${current} ${word}`.length <= maximumCharacters) lines[lines.length - 1] = `${current} ${word}`
    else if (lines.length < maximumLines) lines.push(word)
    else {
      lines[lines.length - 1] = `${current.slice(0, Math.max(1, maximumCharacters - 1))}…`
      break
    }
  }

  return lines.map((line) => line.length > maximumCharacters
    ? `${line.slice(0, Math.max(1, maximumCharacters - 1))}…`
    : line)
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

function textLines(lines: string[], x: number, y: number, size: number, color: string, anchor = 'start'): string {
  return `<text data-role="title" x="${x}" y="${y}" fill="${color}" font-family="Inter, Arial, sans-serif" font-size="${size}" font-weight="750" text-anchor="${anchor}">${lines.map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : Math.round(size * 1.16)}">${escapeXml(line)}</tspan>`).join('')}</text>`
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
    const scale = Math.min(width / 250, height / 180)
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

function metricGrid(
  metrics: StickerMetric[],
  x: number,
  y: number,
  width: number,
  color: string,
  accent: string,
  template: Template,
  layout: CompositionAppearance['layout'],
  compact: boolean,
): string {
  if (template === 'Clean') {
    const rowHeight = compact ? 116 : 112
    return metrics.map((metric, index) => {
      const metricY = y + index * rowHeight
      const value = `${escapeXml(metric.value)}${metric.unit ? ` <tspan font-size="22" opacity=".68">${escapeXml(metric.unit)}</tspan>` : ''}`
      return `<g data-metric="${metric.key}" data-divider="horizontal"><text data-role="metric-label" x="${x}" y="${metricY}" fill="${color}" opacity=".72" font-family="Inter, Arial, sans-serif" font-size="26">${escapeXml(metric.label)}</text><text data-role="metric-value" x="${x + width}" y="${metricY + 50}" fill="${color}" font-family="Inter, Arial, sans-serif" font-size="48" font-weight="850" text-anchor="end">${value}</text><path d="M${x} ${metricY + 82} H${x + width}" stroke="${color}" opacity=".22"/></g>`
    }).join('')
  }

  const minimal = template === 'Minimal'
  const rowHeight = compact ? 142 : 178
  const columnWidth = width / 2
  const distanceIsFull = metrics[0]?.key === 'distance' && (minimal || layout === 'featured')

  return metrics.map((metric, index) => {
    const adjustedIndex = distanceIsFull && index > 0 ? index - 1 : index
    const full = distanceIsFull && index === 0
    const column = full ? 0 : adjustedIndex % 2
    const row = full ? 0 : (distanceIsFull ? 1 : 0) + Math.floor(adjustedIndex / 2)
    const cellX = x + column * columnWidth
    const cellWidth = full ? width : columnWidth
    const metricY = y + row * rowHeight
    const centered = layout === 'centered'
    const contentX = centered ? cellX + cellWidth / 2 : cellX + (minimal ? 26 : 0)
    const anchor = centered ? 'middle' : 'start'
    const valueColor = template === 'Performance' && metric.key === 'distance' ? accent : color
    const valueSize = template === 'Performance' && metric.key === 'distance' ? (compact ? 66 : 72) : (compact ? 49 : 57)
    const divider = minimal
      ? centered
        ? `<path d="M${cellX + 12} ${metricY - 30} H${cellX + cellWidth - 28}" stroke="${accent}" stroke-width="6"/>`
        : `<path d="M${cellX + 3} ${metricY - 24} V${metricY + 92}" stroke="${accent}" stroke-width="6"/>`
      : metric.key === 'distance' && layout === 'featured'
        ? `<path d="M${cellX} ${metricY + 105} H${cellX + cellWidth - 24}" stroke="${color}" opacity=".25"/>`
        : ''
    const unit = metric.unit ? `<text data-role="metric-unit" x="${contentX}" y="${metricY + 104}" fill="${color}" opacity=".72" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="650" text-anchor="${anchor}">${escapeXml(metric.unit)}</text>` : ''
    const dividerOrientation = minimal ? (centered ? 'horizontal' : 'vertical') : metric.key === 'distance' && layout === 'featured' ? 'horizontal' : 'none'
    return `<g data-metric="${metric.key}" data-divider="${dividerOrientation}">${divider}<text data-role="metric-label" x="${contentX}" y="${metricY}" fill="${color}" opacity=".72" font-family="Inter, Arial, sans-serif" font-size="26" text-anchor="${anchor}">${escapeXml(metric.label)}</text><text data-role="metric-value" x="${contentX}" y="${metricY + 63}" fill="${valueColor}" font-family="Inter, Arial, sans-serif" font-size="${valueSize}" font-weight="850" text-anchor="${anchor}">${escapeXml(metric.value)}</text>${unit}</g>`
  }).join('')
}

function background(template: Template, width: number, height: number, accent: string): string {
  if (template === 'Clean') return `<rect width="${width}" height="${height}" fill="url(#clean-bg)"/>`
  return `<rect width="${width}" height="${height}" fill="url(#dark-bg)"/><circle cx="${width * .92}" cy="${height * .30}" r="${width * .55}" fill="${accent}" opacity=".12"/>`
}

function readyArtwork(data: StickerData, appearance: CompositionAppearance, width: number, height: number, color: string, accent: string): string {
  const preset = appearance.preset
  const margin = 86
  const middle = width / 2
  const title = wrapExportText(data.title, 27, 2)
  const top = height * .16
  const header = brand(margin, top, color, accent)
    + textLines(title, margin, top + 100, 60, color)
    + (data.date ? `<text x="${margin}" y="${top + 198}" fill="${color}" opacity=".75" font-family="Arial,sans-serif" font-size="29">${escapeXml(data.date)}</text>` : '')
  const metric = (item: StickerMetric, x: number, y: number, size: number, anchor = 'start', fill = color) =>
    `<g data-metric="${item.key}" text-anchor="${anchor}" fill="${fill}" font-family="Arial,sans-serif"><text x="${x}" y="${y}" font-size="28" opacity=".78">${escapeXml(item.label)}</text><text x="${x}" y="${y + size}" font-weight="800" font-size="${size}">${escapeXml(item.value)}${item.unit ? ` <tspan font-size="26">${escapeXml(item.unit)}</tspan>` : ''}</text></g>`
  const row = (items: StickerMetric[], y: number) => items.map((item, index) =>
    metric(item, margin + (index + .5) * (width - 2 * margin) / items.length, y, items.length > 3 ? 37 : 48, 'middle')).join('')
  if (preset === 'intervals') return shotArtwork(data, appearance, width, height, color, accent)
  if (preset === 'route') {
    const real = data.route ? courseArt(margin, height * .35, width - 2 * margin, height * .37, accent, data.route) : ''
    return header + real + row(data.metrics, height * .81)
  }
  if (preset === 'minimal') {
    return brand(middle, height * .36, color, accent, 'end')
      + textLines(title, middle, height * .47, 60, color, 'middle')
      + `<path d="M${middle - 72} ${height * .59} h144" stroke="${accent}" stroke-width="5"/>`
      + row(data.metrics, height * .67)
  }
  if (preset === 'complete') {
    const rows = data.metrics.map((item, index) => {
      const y = height * .38 + index * height * .09
      return `<path d="M${margin} ${y + 58} H${width - margin}" stroke="${accent}" opacity=".55"/>` + metric(item, margin, y, 47)
    }).join('')
    return header + rows
  }
  const featured = data.metrics.find(item => item.key === (preset === 'performance' ? (data.metrics.some(metric => metric.key === 'speed') ? 'speed' : 'pace') : 'distance')) ?? data.metrics[0]
  const others = data.metrics.filter(item => item !== featured)
  const featuredY = height * .48
  if (preset === 'performance') {
    return header
      + `<rect x="${margin}" y="${featuredY - 70}" width="${width - 2 * margin}" height="245" rx="30" fill="${accent}" opacity=".14"/><path d="M${margin + 30} ${featuredY + 145} h240" stroke="${accent}" stroke-width="7"/>`
      + (featured ? metric(featured, margin + 36, featuredY, 111, 'start', color) : '')
      + row(others, height * .74)
  }
  return header + (featured ? metric(featured, middle, featuredY, 146, 'middle') : '')
    + `<path d="M${margin} ${height * .68} H${width - margin}" stroke="${accent}" stroke-width="6"/>`
    + row(others, height * .76)
}

function shotArtwork(data: StickerData, appearance: CompositionAppearance, width: number, height: number, color: string, accent: string) {
  const style = appearance.shots ?? shotStyleDefaults
  const layout = layoutShots(data.shots ?? [], data.shotPage)
  const left = 70
  const right = width - left
  const text = (value: string, x: number, y: number, size: number, anchor = 'start', weight = 600) =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" font-family="Inter,Arial,sans-serif">${escapeXml(value)}</text>`
  const info = [`${layout.count} ${layout.count === 1 ? 'tiro' : 'tiros'}`, data.date,
    layout.pages > 1 ? `Página ${layout.page + 1}/${layout.pages}` : null].filter(Boolean).join(' · ')
  const header = brand(left, 106, color, accent) + textLines(wrapExportText(data.title, 30), left, 180, 52, color)
    + text(info, left, 280, 30)
  if (!layout.count) return header + text('Selecione tiros em Análises para gerar o gráfico.', left, height * .48, 32)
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
      + text(shot.label, left, baseline, size)
      + `<rect x="${barStart}" y="${center - thickness / 2}" width="${barWidth}" height="${thickness}" fill="${color}" opacity=".14" rx="${thickness / 2}"/><rect data-shot-bar="" x="${barStart}" y="${center - thickness / 2}" width="${(barWidth * shot.fraction).toFixed(6)}" height="${thickness}" fill="${accent}" rx="${thickness / 2}"/>`
      + (style.distances ? text(`${Math.round(shot.meters!)} m`, right - 174, baseline, size * .85, 'end') : '')
      + text(`${shot.pace}/km`, right, baseline, size, 'end', 750) + '</g>'
  }).join('')
  const footerY = height * .932
  const footer = style.summary
    ? `<path d="M${left} ${footerY - 37} H${right}" stroke="${accent}" opacity=".65"/>`
      + text(`${(layout.meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`, left, footerY + 17, 39)
      + text(formatPace(Math.round(layout.seconds)), width / 2, footerY + 17, 39, 'middle')
      + text(`${formatPace(Math.round(layout.pace!))}/km`, right, footerY + 17, 39, 'end')
    : ''
  return header + rows + footer
    + (layout.omitted ? text(`${layout.omitted} sem dados suficientes`, right, 280, 25, 'end') : '')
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
  const titleLines = wrapExportText(data.title, compact ? 25 : 28, 2)
  const defs = `<defs><linearGradient id="dark-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#252d39"/><stop offset=".72" stop-color="#0b0e13"/></linearGradient><linearGradient id="clean-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffaf2"/><stop offset="1" stop-color="#e9dfd1"/></linearGradient></defs>`
  const shotBackground = appearance.preset === 'intervals' ? appearance.shots?.background : undefined
  const bg = transparent || options.hasPhoto ? ''
    : shotBackground === 'ink' || shotBackground === 'paper'
      ? `<rect width="${width}" height="${height}" fill="${shotBackground === 'ink' ? '#0b0e13' : '#fffaf2'}"/>`
      : background(template, width, height, accent)
  let content = ''

  if (data.muscleGroups) {
    const titleY = compact ? 215 : 340
    const mapY = compact ? 425 : 630
    const mapScale = compact ? 2 : 2.75
    const muscleLabels = data.muscleGroups.map(group => muscleNames[group])
    const map = appearance.muscleMap === false
      ? textLines(Array.from({ length: Math.ceil(muscleLabels.length / 3) }, (_, index) => muscleLabels.slice(index * 3, index * 3 + 3).join(' · ')), width / 2, mapY, 31, color, 'middle')
      : muscleArtwork(data.muscleGroups, accent, color, width / 2 - 105 * mapScale, mapY, mapScale)
    content = `<g data-sport="strength">${brand(margin, compact ? 100 : 170, color, accent)}${textLines(titleLines, margin, titleY, compact ? 62 : 72, color)}${data.date ? `<text x="${margin}" y="${titleY + 115}" fill="${color}" font-size="29">${escapeXml(data.date)}</text>` : ''}${map}${metricGrid(data.metrics, margin, compact ? 1010 : 1450, width - margin * 2, color, accent, template, appearance.layout, compact)}</g>`
  } else if (appearance.preset) {
    content = `<g data-ready-model="${appearance.preset}">${readyArtwork(data, appearance, width, height, color, accent)}</g>`
  } else if (template === 'Minimal') {
    const titleY = compact ? 350 : 620
    const metricsY = compact ? 650 : 1020
    content = `${brand(margin, compact ? 125 : 270, color, accent)}${textLines(titleLines, appearance.layout === 'centered' ? width / 2 : margin, titleY, compact ? 67 : 76, color, appearance.layout === 'centered' ? 'middle' : 'start')}${data.date ? `<text x="${appearance.layout === 'centered' ? width / 2 : margin}" y="${titleY + 118}" fill="${color}" opacity=".72" font-family="Inter, Arial, sans-serif" font-size="28" text-anchor="${appearance.layout === 'centered' ? 'middle' : 'start'}">${escapeXml(data.date)}</text>` : ''}${courseArt(margin, compact ? 430 : 735, width - margin * 2, compact ? 170 : 230, accent, data.route)}${metricGrid(data.metrics, margin, metricsY, width - margin * 2, color, accent, template, appearance.layout, compact)}<rect x="${margin}" y="${height - (compact ? 95 : 220)}" width="180" height="12" rx="6" fill="${accent}"/>`
  } else if (template === 'Clean') {
    const courseY = compact ? 300 : 520
    const metricsY = compact ? 680 : 1120
    content = `${textLines(titleLines, margin, compact ? 150 : 280, compact ? 61 : 70, color)}${data.date ? `<text x="${margin}" y="${compact ? 300 : 430}" fill="${color}" opacity=".68" font-family="Inter, Arial, sans-serif" font-size="28">${escapeXml(data.date)}</text>` : ''}<text x="${width - margin}" y="${compact ? 125 : 270}" fill="${accent}" font-family="Inter, Arial, sans-serif" font-size="27" font-weight="900" letter-spacing="5" text-anchor="end">RUNLAB</text>${courseArt(margin, courseY, width - margin * 2, compact ? 270 : 390, accent, data.route)}${metricGrid(data.metrics, margin, metricsY, width - margin * 2, color, accent, template, appearance.layout, compact)}${brand(width - margin, height - (compact ? 72 : 240), color, accent, 'end')}`
  } else {
    const courseY = compact ? 180 : 330
    const panelY = compact ? 520 : 900
    content = `${brand(margin, compact ? 115 : 270, color, accent)}${courseArt(margin, courseY, width - margin * 2, compact ? 300 : 420, accent, data.route)}<path d="M${margin} ${panelY} V${height - (compact ? margin : 220)}" stroke="${accent}" stroke-width="9"/>${textLines(titleLines, margin + 40, panelY + 90, compact ? 60 : 68, color)}${data.date ? `<text x="${margin + 40}" y="${panelY + (titleLines.length > 1 ? 245 : 170)}" fill="${color}" opacity=".72" font-family="Inter, Arial, sans-serif" font-size="28">${escapeXml(data.date)}</text>` : ''}${metricGrid(data.metrics, margin + 40, panelY + (titleLines.length > 1 ? 365 : 290), width - margin * 2 - 60, color, accent, template, appearance.layout, compact)}`
  }

  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${bg}${content}${characterMarkup(data.character, width, height)}</svg>`,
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
