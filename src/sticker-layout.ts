import type { StickerMetric } from './sticker-data.ts'

export type Area = { x: number; y: number; width: number; height: number }
type Anchor = 'start' | 'middle' | 'end'
type TextStyle = { size: number; color: string; weight?: number; anchor?: Anchor; opacity?: number; role?: string }
const family = 'Arial, sans-serif'
let measurement: CanvasRenderingContext2D | null | undefined

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character] ?? character)
}

function textWidth(value: string, size: number, weight: number): number {
  if (measurement === undefined && typeof document !== 'undefined') {
    measurement = document.createElement('canvas').getContext('2d')
  }
  if (!measurement) return Array.from(value).reduce((total, letter) => total + (
    /[\s.,:ilI!]/u.test(letter) ? .30 : /[MW↔]/u.test(letter) ? .95 : /[A-Z0-9]/u.test(letter) ? .65 : .56
  ) * size, 0)

  measurement.font = `${weight} ${size}px ${family}`
  return measurement.measureText(value).width
}

function wrap(value: string, width: number, size: number, weight: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of value.normalize().trim().split(/\s+/u)) {
    const combined = line ? `${line} ${word}` : word
    if (textWidth(combined, size, weight) <= width) {
      line = combined
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const letter of word) {
      if (line && textWidth(line + letter, size, weight) > width) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  return line ? [...lines, line] : lines
}

export function boundedText(value: string, x: number, y: number, width: number, style: TextStyle): string {
  const { size, color, weight = 400, anchor = 'start', opacity = 1, role } = style
  const measured = textWidth(value, size, weight)
  const fit = measured > width ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : ''
  return `<text${role ? ` data-role="${role}"` : ''} x="${x}" y="${y}" fill="${color}" opacity="${opacity}" font-family="${family}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${fit}>${escapeXml(value)}</text>`
}

export function titleArtwork(value: string, area: Area, style: TextStyle, anchor: Anchor = 'start'): string {
  const content = value.trim() || 'Sua corrida'
  const weight = style.weight ?? 750
  let size = style.size
  let lines = wrap(content, area.width - 8, size, weight)
  while (size > 34 && lines.length * size * 1.18 > area.height) {
    size -= 2
    lines = wrap(content, area.width - 8, size, weight)
  }
  const step = Math.min(size * 1.18, area.height / lines.length)
  const x = anchor === 'middle' ? area.x + area.width / 2 : area.x
  return `<g data-sticker-title="" aria-label="${escapeXml(content)}">${lines.map((line, index) =>
    boundedText(line, x, area.y + step * (index + .82), area.width - 8, { ...style, size, weight, anchor, role: 'title' })
  ).join('')}</g>`
}

type MetricStyle = {
  color: string
  accent: string
  columns: number
  align: Anchor
  valueSize: number
  rowHeight: number
  divider?: 'horizontal' | 'vertical'
  units?: 'inline' | 'stack'
  highlightDistance?: boolean
  featured?: boolean
  bottomDivider?: boolean
}

/**
 * Lays out complete metrics inside a reserved region. Every row shares a label
 * line count and a value baseline, even when only one label needs to wrap.
 */
export function metricArtwork(metrics: StickerMetric[], area: Area, style: MetricStyle): string {
  if (!metrics.length) return ''
  const rows: StickerMetric[][] = []
  let items = metrics
  if (style.featured && metrics[0].key === 'distance') {
    rows.push([metrics[0]])
    items = metrics.slice(1)
  }
  while (items.length) {
    const count = Math.ceil(items.length / Math.ceil(items.length / style.columns))
    rows.push(items.slice(0, count))
    items = items.slice(count)
  }

  const gap = 18
  const rowHeight = Math.min(style.rowHeight, (area.height - gap * (rows.length - 1)) / rows.length)
  return rows.map((row, index) => {
    const y = area.y + index * (rowHeight + gap)
    const cellWidth = (area.width - gap * (row.length - 1)) / row.length
    const labelSize = Math.min(28, Math.floor(rowHeight * .23))
    const step = labelSize * 1.20
    const horizontalPadding = style.divider === 'vertical' ? 23 : 12
    const usableWidth = cellWidth - 2 * horizontalPadding - 8
    const wrapped = row.map(item => wrap(item.label, usableWidth, labelSize, 400))
    const lineCount = Math.max(...wrapped.map(lines => lines.length))
    const stacked = style.units === 'stack' && row.some(item => item.unit)
    const unitSize = Math.min(style.units === 'stack' ? 22 : 26, Math.floor(rowHeight * .17))
    const labelY = y + 8 + labelSize
    const valuesTop = y + 8 + lineCount * step + 6
    const valueSize = Math.min(style.valueSize, Math.floor((y + rowHeight - valuesTop - (stacked ? unitSize + 7 : 7)) / 1.20))
    const valueY = valuesTop + valueSize * .90

    return row.map((item, column) => {
      const cellX = area.x + column * (cellWidth + gap)
      const x = style.align === 'middle' ? cellX + cellWidth / 2
        : style.align === 'end' ? cellX + cellWidth - horizontalPadding - 4 : cellX + horizontalPadding + 4
      const color = style.highlightDistance && item.key === 'distance' ? style.accent : style.color
      const ruleY = style.bottomDivider ? y + rowHeight : y + 2
      const divider = style.divider === 'vertical'
        ? `<path d="M${cellX + 3} ${y + 4} V${y + rowHeight - 5}" stroke="${style.accent}" stroke-width="6"/>`
        : style.divider === 'horizontal'
          ? `<path d="M${cellX + 9} ${ruleY} H${cellX + cellWidth - 9}" stroke="${style.accent}" opacity="${style.bottomDivider ? '.55' : '1'}" stroke-width="${style.bottomDivider ? 1 : 6}"/>` : ''
      const label = wrapped[column].map((line, lineIndex) => boundedText(line, x, labelY + step * lineIndex, usableWidth,
        { size: labelSize, color: style.color, anchor: style.align, opacity: .78, role: 'metric-label' })).join(' ')
      const units = item.unit && (stacked
        ? boundedText(item.unit, x, valueY + valueSize * .25 + unitSize, usableWidth,
          { size: unitSize, color: style.color, anchor: style.align, opacity: .72, weight: 650, role: 'metric-unit' })
        : inlineValue(item, x, valueY, usableWidth, valueSize, unitSize, color, style.align))
      const value = stacked || !item.unit ? boundedText(item.value, x, valueY, usableWidth,
        { size: valueSize, color, anchor: style.align, weight: 850, role: 'metric-value' }) : ''
      return `<g data-metric="${item.key}" data-cell="${[cellX, y, cellWidth, rowHeight].join(' ')}" data-divider="${style.divider ?? 'none'}">${divider}${label}${value}${units}</g>`
    }).join('')
  }).join('')
}

function inlineValue(item: StickerMetric, x: number, y: number, width: number, size: number, unitSize: number, color: string, anchor: Anchor): string {
  const gap = 8
  const unitWidth = textWidth(item.unit, unitSize, 650)
  const valueWidth = Math.min(width - unitWidth - gap, textWidth(item.value, size, 850))
  const full = valueWidth + unitWidth + gap
  const start = anchor === 'middle' ? x - full / 2 : anchor === 'end' ? x - full : x
  return boundedText(item.value, start, y, valueWidth, { size, color, weight: 850, role: 'metric-value' })
    + ' ' + boundedText(item.unit, start + valueWidth + gap, y, unitWidth, { size: unitSize, color, weight: 650, role: 'metric-unit' })
}
