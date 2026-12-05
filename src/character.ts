export const characterNames = { run: 'Corrida', bike: 'Ciclismo', lift: 'Musculação' } as const
export type CharacterKind = keyof typeof characterNames
export type Character = { kind: CharacterKind; color: string; size: number; x: number; y: number; speed: number; visible: boolean }
export const defaultCharacter: Character = { kind: 'run', color: '#ff914d', size: 132, x: .83, y: .87, speed: 1, visible: true }

export function characterForSticker(character: Character | null | undefined, ready: boolean, strength: boolean, positioned = false) {
  if (!ready || positioned || !character || character.x !== defaultCharacter.x || character.size !== defaultCharacter.size
    || (character.y !== defaultCharacter.y && !(strength && character.y === .46))) return character
  return { ...character, x: .92, y: strength ? .46 : .06 }
}

export function isCharacter(value: unknown): value is Character {
  if (!value || typeof value !== 'object') return false
  const c = value as Partial<Character>
  const between = (n: unknown, min: number, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max
  return typeof c.kind === 'string' && Object.hasOwn(characterNames, c.kind) && typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color)
    && between(c.size, 72, 240) && between(c.x, 0, 1) && between(c.y, 0, 1)
    && between(c.speed, .6, 1.6) && typeof c.visible === 'boolean'
}

type Point = readonly [number, number]
type Line = { points: Point[]; faint?: boolean }
type Ring = { x: number; y: number; r: number }

export function characterPose(kind: CharacterKind, cycles: number): { lines: Line[]; rings: Ring[] } {
  const phase = ((cycles % 1) + 1) % 1 * Math.PI * 2
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  if (kind === 'run') {
    return {
      rings: [{ x: 62, y: 17, r: 7 }],
      lines: [
        { points: [[55, 29], [49, 43], [40 + s * 13, 44 + c * 4]], faint: true },
        { points: [[47, 56], [48 - s * 18, 72], [50 - s * 27, 89 - Math.max(0, -c) * 15]], faint: true },
        { points: [[56, 28], [47, 56]] },
        { points: [[54, 34], [51 + s * 12, 45], [62 + s * 14, 42 - c * 4]] },
        { points: [[47, 56], [48 + s * 18, 72], [50 + s * 27, 89 - Math.max(0, c) * 15]] },
      ],
    }
  }
  if (kind === 'bike') {
    const a: Point = [51 + c * 10, 65 + s * 10]
    const b: Point = [51 - c * 10, 65 - s * 10]
    return {
      rings: [{ x: 20, y: 72, r: 16 }, { x: 81, y: 72, r: 16 }, { x: 62, y: 17, r: 6 }],
      lines: [
        { points: [[20, 72], [37, 47], [51, 65], [20, 72]] },
        { points: [[37, 47], [70, 47], [81, 72], [70, 47], [51, 65]] },
        { points: [[34, 46], [43, 46]] },
        { points: [[37, 42], [50 - c * 7, 53 - s * 4], b], faint: true },
        { points: [[37, 42], [53, 26], [60, 39], [71, 44]] },
        { points: [[37, 42], [52 + c * 8, 54 + s * 5], a] },
        { points: [a, b] },
      ],
    }
  }
  const handY = 29 - c * 16
  return {
    rings: [{ x: 50, y: 36, r: 7 }],
    lines: [
      { points: [[50, 47], [50, 69], [36, 91], [29, 91]] },
      { points: [[50, 69], [63, 91], [71, 91]] },
      { points: [[45, 48], [33 - c * 4, 41], [30, handY]] },
      { points: [[55, 48], [67 + c * 4, 41], [70, handY]] },
      { points: [[17, handY], [83, handY]] },
      { points: [[20, handY - 6], [20, handY + 6]] },
      { points: [[80, handY - 6], [80, handY + 6]] },
    ],
  }
}

export function characterPlacement(c: Character, width: number, height: number) {
  return { x: (width - c.size) * c.x, y: (height - c.size) * c.y, scale: c.size / 100 }
}

export function characterSvg(c: Character, cycles: number) {
  const { lines, rings } = characterPose(c.kind, cycles)
  return lines.map(line => `<polyline points="${line.points.map(point => point.join(',')).join(' ')}"${line.faint ? ' opacity=".48"' : ''}/>`).join('')
    + rings.map(({ x, y, r }) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')
}

export function characterMarkup(c: Character | null | undefined, width: number, height: number) {
  if (!c?.visible) return ''
  const { x, y, scale } = characterPlacement(c, width, height)
  return `<g data-character="${c.kind}" transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${c.color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${characterSvg(c, 0)}</g>`
}

export function drawCharacter(context: CanvasRenderingContext2D, c: Character, cycles: number, width: number, height: number) {
  const { x, y, scale } = characterPlacement(c, width, height)
  const { lines, rings } = characterPose(c.kind, cycles)
  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  context.strokeStyle = c.color
  context.lineWidth = 4
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const line of lines) {
    context.globalAlpha = line.faint ? .48 : 1
    context.beginPath()
    const [first, ...points] = line.points
    context.moveTo(...first)
    for (const point of points) context.lineTo(...point)
    context.stroke()
  }
  context.globalAlpha = 1
  for (const ring of rings) {
    context.beginPath()
    context.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2)
    context.stroke()
  }
  context.restore()
}

export const clipDuration = (speed: number) => Math.round(3.5 * speed) / speed
