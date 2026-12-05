import type { Character } from './character.ts'
import type { Shot } from './interval-art.ts'
import type { MetricKey } from './studio-config'
import type { RouteDrawing } from './route-geometry'
import type { RouteAppearance } from './studio-config'

export type StickerMetric = {
  key: MetricKey
  label: string
  value: string
  unit: string
}

import type { Muscle } from './sports.ts'

export type StickerData = {
  muscleGroups?: Muscle[]
  shots?: Shot[]
  shotPage?: number
  character?: Character | null
  characterPositionExplicit?: boolean
  title: string
  date?: string
  metrics: StickerMetric[]
  /** undefined = ilustração manual; null = atividade importada sem GPS */
  route?: { drawing: RouteDrawing; appearance: RouteAppearance } | null
}
