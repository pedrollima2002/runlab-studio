import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'

const ROW_HEIGHT = 44

export const WheelPicker = memo(function WheelPicker({ label, value, max, digits = 2, onChange }: {
  label: string
  value: number
  max: number
  digits?: number
  onChange: (value: number) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const lastValue = useRef(-1)
  const highlighted = useRef(-1)
  const settleTimer = useRef<number | undefined>(undefined)
  const touching = useRef(false)
  const drag = useRef<{ pointer: number; y: number; scroll: number } | null>(null)
  const bounded = (number: number) => Math.max(0, Math.min(max, number))
  const formatted = (number: number) => String(number).padStart(digits, '0')
  const rows = useMemo(() => Array.from({ length: max + 1 }, (_, number) =>
    <div key={number} aria-hidden="true" className="wheel-row">{String(number).padStart(digits, '0')}</div>
  ), [max, digits])

  useEffect(() => () => window.clearTimeout(settleTimer.current), [])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    element.children[highlighted.current]?.removeAttribute('data-centered')
    element.children[value]?.setAttribute('data-centered', '')
    highlighted.current = value
    if (lastValue.current === value) return
    const align = () => {
      lastValue.current = value
      element.scrollTop = value * ROW_HEIGHT
    }
    // A closed dialog has no scroll box until showModal runs.
    if (!element.clientHeight) {
      const frame = requestAnimationFrame(align)
      return () => cancelAnimationFrame(frame)
    }
    align()
  }, [value, rows])

  function publish(position: number) {
    const next = bounded(Math.round(position / ROW_HEIGHT))
    if (lastValue.current !== next) {
      lastValue.current = next
      onChange(next)
    }
  }

  function settle(element: HTMLDivElement) {
    window.clearTimeout(settleTimer.current)
    if (touching.current || drag.current) return
    settleTimer.current = window.setTimeout(() => {
      const top = bounded(Math.round(element.scrollTop / ROW_HEIGHT)) * ROW_HEIGHT
      if (Math.abs(element.scrollTop - top) > .5) element.scrollTop = top
      publish(element.scrollTop)
    }, 160)
  }

  return <div className="wheel-control">
    <span className="wheel-label">{label}</span>
    <div className="wheel-frame">
      <div className="wheel-scroll" ref={scroller} role="spinbutton" tabIndex={0} aria-label={label}
        aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={formatted(value)}
        onScroll={event => {
          if (lastValue.current === -1) return
          publish(event.currentTarget.scrollTop)
          settle(event.currentTarget)
        }}
        onTouchStart={() => { touching.current = true; window.clearTimeout(settleTimer.current) }}
        onTouchEnd={event => { touching.current = false; settle(event.currentTarget) }}
        onTouchCancel={event => { touching.current = false; settle(event.currentTarget) }}
        onKeyDown={event => {
          const increments: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }
          if (!Object.hasOwn(increments, event.key) && event.key !== 'Home' && event.key !== 'End') return
          event.preventDefault()
          const next = bounded(event.key === 'Home' ? 0 : event.key === 'End' ? max : value + increments[event.key])
          event.currentTarget.scrollTop = next * ROW_HEIGHT
          publish(next * ROW_HEIGHT)
        }}
        onPointerDown={event => {
          if (event.pointerType !== 'mouse' || event.button !== 0) return
          const element = event.currentTarget
          drag.current = { pointer: event.pointerId, y: event.clientY, scroll: element.scrollTop }
          element.setPointerCapture(event.pointerId)
          element.dataset.dragging = ''
        }}
        onPointerMove={event => {
          const current = drag.current
          if (current?.pointer !== event.pointerId) return
          event.currentTarget.scrollTop = current.scroll + current.y - event.clientY
          publish(event.currentTarget.scrollTop)
        }}
        onLostPointerCapture={event => {
          if (drag.current?.pointer !== event.pointerId) return
          drag.current = null
          const element = event.currentTarget
          const top = bounded(Math.round(element.scrollTop / ROW_HEIGHT)) * ROW_HEIGHT
          delete element.dataset.dragging
          element.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
          publish(top)
        }}>
        {rows}
      </div>
    </div>
  </div>
})
