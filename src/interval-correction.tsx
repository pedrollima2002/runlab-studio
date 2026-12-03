import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { formatChartPace, formatChartTime } from './activity-charts.tsx'
import { calculateIntervalCorrection, type IntervalCorrection, type IntervalSelection } from './activity-intervals.ts'
import { WheelPicker } from './wheel-picker.tsx'

export function IntervalCorrectionDialog({ item, number, onClose, onSave, onTimestamps }: {
  item: IntervalSelection
  number: number
  onClose: () => void
  onSave: (metrics: IntervalCorrection) => void
  onTimestamps: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const initial = item.correction ?? item.measured
  const inferredPace = initial.pace ?? 0
  const initialMode = item.correction?.mode ?? 'pace'
  const [mode, setMode] = useState<'pace' | 'time'>(initialMode)
  const [meters, setMeters] = useState(() => Math.round(initial.meters ?? 0))
  const [clock, setClock] = useState(() => Math.round(initialMode === 'pace' ? inferredPace : initial.seconds))
  const correction = calculateIntervalCorrection(meters, mode, clock)
  const setKilometers = useCallback((value: number) => setMeters(current => value * 1000 + current % 1000), [])
  const setMeterRemainder = useCallback((value: number) => setMeters(current => Math.floor(current / 1000) * 1000 + value), [])
  const setMinutes = useCallback((value: number) => setClock(current => value * 60 + current % 60), [])
  const setSeconds = useCallback((value: number) => setClock(current => Math.floor(current / 60) * 60 + value), [])

  useLayoutEffect(() => {
    dialog.current?.showModal()
  }, [])

  function changeMode(next: 'pace' | 'time') {
    if (mode === next) return
    const nextValue = next === 'time' ? correction?.seconds ?? initial.seconds : correction?.pace ?? inferredPace
    setClock(Math.round(nextValue))
    setMode(next)
  }

  return <dialog className="interval-correction-dialog" ref={dialog} aria-labelledby="interval-correction-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <h3 id="interval-correction-title">Corrigir métricas · Tiro {number}</h3>
    <div className="interval-actions">
      <button className="button" type="button" aria-pressed={mode === 'pace'} onClick={() => changeMode('pace')}>Distância + Pace</button>
      <button className="button" type="button" aria-pressed={mode === 'time'} onClick={() => changeMode('time')}>Distância + Tempo</button>
    </div>
    <fieldset className="wheel-group">
      <legend>Distância</legend>
      <WheelPicker label="Quilômetros" value={Math.floor(meters / 1000)} max={Math.max(199, Math.floor(Math.round(initial.meters ?? 0) / 1000))} onChange={setKilometers} />
      <WheelPicker label="Metros" value={meters % 1000} max={999} digits={3} onChange={setMeterRemainder} />
    </fieldset>
    <fieldset className="wheel-group">
      <legend>{mode === 'pace' ? 'Pace (min/km)' : 'Tempo'}</legend>
      <WheelPicker label={mode === 'pace' ? 'Minutos do pace' : 'Minutos do tempo'} value={Math.floor(clock / 60)} max={Math.max(mode === 'pace' ? 59 : 599, Math.floor(clock / 60))} onChange={setMinutes} />
      <WheelPicker label={mode === 'pace' ? 'Segundos do pace' : 'Segundos do tempo'} value={clock % 60} max={59} onChange={setSeconds} />
    </fieldset>
    <output className="correction-result">{correction
      ? mode === 'pace' ? `Tempo calculado: ${formatChartTime(correction.seconds)}` : `Pace calculado: ${formatChartPace(correction.pace)}`
      : 'Selecione uma distância e um pace ou tempo maiores que zero.'}</output>
    <div className="interval-actions">
      <button className="button primary" type="button" disabled={!correction} onClick={() => { if (correction) onSave(correction) }}>Salvar correção</button>
      <button className="button" type="button" onClick={onClose}>Cancelar</button>
    </div>
    <button className="button" type="button" onClick={onTimestamps}>Ajuste avançado por timestamps</button>
  </dialog>
}
