import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { characterPlacement, type Character } from './character.ts'
import { moveCharacter, type CharacterPosition, type GripPoint } from './character-gesture.ts'

export type CharacterEditor = { onMove: (position: CharacterPosition) => void; onEnd: () => void }

export function CharacterHandle({ character, width, height, edit }: {
  character: Character; width: number; height: number; edit: CharacterEditor
}) {
  const [selected, setSelected] = useState(false)
  const [active, setActive] = useState(false)
  const points = useRef(new Map<number, GripPoint>())
  const gesture = useRef<{ base: Character; start: GripPoint[]; current: Character; dirty: boolean } | null>(null)
  const frame = useRef(0)
  const overlay = useRef<SVGSVGElement>(null)

  useEffect(() => {
    function outside(event: globalThis.PointerEvent) {
      if (!(event.target instanceof Node) || !overlay.current?.contains(event.target)) setSelected(false)
    }
    window.addEventListener('pointerdown', outside, true)
    return () => {
      cancelAnimationFrame(frame.current)
      window.removeEventListener('pointerdown', outside, true)
    }
  }, [])

  function project(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM()
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    event.stopPropagation()
    if (points.current.size >= 2 || (event.pointerType === 'mouse' && event.button !== 0)) return
    const point = project(event)
    if (!point) return
    if (event.pointerType === 'mouse') event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    points.current.set(event.pointerId, point)
    const current = gesture.current?.current ?? character
    gesture.current = { base: current, current, start: [...points.current.values()], dirty: gesture.current?.dirty ?? false }
    setSelected(true)
    setActive(true)
  }

  function publish() {
    frame.current = 0
    const editState = gesture.current
    if (!editState?.dirty) return
    editState.dirty = false
    edit.onMove(editState.current)
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current || !points.current.has(event.pointerId)) return
    event.stopPropagation()
    const point = project(event)
    if (!point) return
    points.current.set(event.pointerId, point)
    const position = moveCharacter(current.base, current.start, [...points.current.values()], width, height)
    current.current = { ...current.current, ...position }
    current.dirty = true
    if (!frame.current) frame.current = requestAnimationFrame(publish)
  }

  function end(event: PointerEvent<SVGSVGElement>) {
    if (!points.current.delete(event.pointerId)) return
    event.stopPropagation()
    cancelAnimationFrame(frame.current)
    publish()
    const current = gesture.current?.current
    if (points.current.size && current) {
      gesture.current = { base: current, current, start: [...points.current.values()], dirty: false }
      return
    }
    gesture.current = null
    setActive(false)
    edit.onEnd()
  }

  const { x, y } = characterPlacement(character, width, height)
  return <svg ref={overlay} className="character-handle" data-active={active || undefined} viewBox={`0 0 ${width} ${height}`} aria-hidden="true"
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
    <rect data-character-handle="" x={x} y={y} width={character.size} height={character.size} rx="14"
      fill="transparent" stroke={selected ? character.color : 'none'} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>
}
