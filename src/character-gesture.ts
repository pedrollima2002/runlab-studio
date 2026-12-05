import { characterPlacement, type Character } from './character.ts'

export type GripPoint = { x: number; y: number }
export type CharacterPosition = Pick<Character, 'size' | 'x' | 'y'>
const center = ([a, b]: GripPoint[]) => b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a
const span = ([a, b]: GripPoint[]) => b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

export function moveCharacter(base: Character, start: GripPoint[], current: GripPoint[], width: number, height: number): CharacterPosition {
  const from = center(start)
  const to = center(current)
  const originalSpan = span(start)
  if (!from || !to) return base
  const size = clamp(originalSpan >= 4 ? base.size * span(current) / originalSpan : base.size, 72, 240)
  const placement = characterPlacement(base, width, height)
  const ratio = size / base.size
  return {
    size,
    x: clamp((to.x + (placement.x - from.x) * ratio) / (width - size), 0, 1),
    y: clamp((to.y + (placement.y - from.y) * ratio) / (height - size), 0, 1),
  }
}
