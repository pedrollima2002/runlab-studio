import { formatPace } from './pace.ts'

export const SHOTS_PER_PAGE = 20
export type Shot = { meters: number | null; seconds: number; corrected: boolean }
export type ShotStyle = { detail: boolean; distances: boolean; summary: boolean; background: 'template' | 'ink' | 'paper' }
export const shotStyleDefaults: ShotStyle = { detail: false, distances: false, summary: true, background: 'template' }

export function isShotStyle(value: unknown): value is ShotStyle {
  if (!value || typeof value !== 'object') return false
  const style = value as Partial<ShotStyle>
  return typeof style.detail === 'boolean' && typeof style.distances === 'boolean' && typeof style.summary === 'boolean'
    && (style.background === 'template' || style.background === 'ink' || style.background === 'paper')
}

export function isShot(value: unknown): value is Shot {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<Shot>
  return typeof row.meters === 'number' && Number.isFinite(row.meters) && row.meters > 0
    && typeof row.seconds === 'number' && Number.isFinite(row.seconds) && row.seconds > 0 && typeof row.corrected === 'boolean'
}

export function layoutShots(shots: Shot[], requestedPage = 0) {
  const valid = shots.flatMap((shot, index) => {
    if (!isShot(shot)) return []
    const speed = shot.meters! / shot.seconds
    const secondsPerKm = 1000 / speed
    return Number.isFinite(speed) && Number.isFinite(secondsPerKm) && speed > 0 ? [{ ...shot, index, speed, secondsPerKm }] : []
  })
  const max = valid.reduce((fastest, shot) => Math.max(fastest, shot.speed), 0)
  const pages = Math.max(1, Math.ceil(valid.length / SHOTS_PER_PAGE))
  const page = Math.min(Math.max(0, Math.floor(requestedPage)), pages - 1)
  const meters = valid.reduce((sum, shot) => sum + shot.meters!, 0)
  const seconds = valid.reduce((sum, shot) => sum + shot.seconds, 0)
  return {
    pages, page, count: valid.length, omitted: shots.length - valid.length, meters, seconds,
    pace: meters > 0 ? seconds * 1000 / meters : null,
    rows: valid.slice(page * SHOTS_PER_PAGE, (page + 1) * SHOTS_PER_PAGE).map(shot => ({
      ...shot, label: `T${shot.index + 1}`, pace: formatPace(Math.round(shot.secondsPerKm)), fraction: .10 + .90 * shot.speed / max,
    })),
  }
}
