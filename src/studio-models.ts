import { characterForSticker, isCharacter, type Character } from './character.ts'
import { shotStyleDefaults } from './interval-art.ts'
import type { ExportFormat } from './export-engine.ts'
import { defaultPhotoAdjustments, isPhotoAdjustments, type PhotoAdjustments } from './photo.ts'
import { accentColors, compatibleTextColors, isAppearance, isRouteAppearance, metricIsVisible, type Appearance, type EditorState, type MetricKey, type RouteAppearance } from './studio-config.ts'

export const MODELS_KEY = 'runlab-studio:visual-models'
export const MODEL_LIMIT = 30
const VERSION = 1
const METRICS: MetricKey[] = ['distance', 'duration', 'pace', 'heartRate', 'elevation', 'speed', 'exercises', 'sets']

type Style = {
  appearance: Appearance
  route: Omit<RouteAppearance, 'privacyTrimMeters'>
  character: Character | null
  photo: PhotoAdjustments
  format: ExportFormat
}
export type SavedModel = { id: string; name: string; style: Style }

function appearanceOf({ template, accentColor, textColor, mode, layout, visibility, preset, shots, muscleMap }: Appearance): Appearance {
  return { template, accentColor, textColor, mode, layout, ...(preset ? { preset } : {}),
    ...(muscleMap === undefined ? {} : { muscleMap }),
    ...(shots ? { shots: {
      detail: shots.detail ?? shotStyleDefaults.detail, distances: shots.distances, summary: shots.summary, background: shots.background,
    } } : {}), visibility: {
    distance: visibility.distance, duration: visibility.duration, pace: visibility.pace,
    heartRate: visibility.heartRate, elevation: visibility.elevation,
    ...(visibility.speed === undefined ? {} : { speed: visibility.speed }),
    ...(visibility.exercises === undefined ? {} : { exercises: visibility.exercises }),
    ...(visibility.sets === undefined ? {} : { sets: visibility.sets }),
  } }
}

function routeOf({ color, thickness, scale, offsetX, offsetY, visible, showMarkers }: Style['route']): Style['route'] {
  return { color, thickness, scale, offsetX, offsetY, visible, showMarkers }
}

function characterOf(c: Character | null | undefined): Character | null {
  if (!c) return null
  const { kind, color, size, x, y, speed, visible } = c
  return { kind, color, size, x, y, speed, visible }
}

function photoOf({ zoom, focalX, focalY, darkness, gradient }: PhotoAdjustments): PhotoAdjustments {
  return { zoom, focalX, focalY, darkness, gradient }
}

export function captureModelStyle(state: EditorState, format: ExportFormat): Style {
  return {
    appearance: appearanceOf(state.appearance), route: routeOf(state.routeAppearance),
    character: characterOf(characterForSticker(state.character, Boolean(state.appearance.preset), state.sport === 'strength', state.characterPositionExplicit)), photo: photoOf(state.photoPreferences ?? defaultPhotoAdjustments), format,
  }
}

export function applyModelStyle(state: EditorState, model: SavedModel, available: MetricKey[]) {
  const { appearance, route, character, photo, format } = model.style
  const next = appearanceOf(appearance)
  if (next.preset === 'intervals' && state.sport && state.sport !== 'running') delete next.preset
  if (next.preset === 'route' && state.sport === 'strength') delete next.preset
  for (const key of METRICS) if (available.includes(key) || next.visibility[key] !== undefined) next.visibility[key] = metricIsVisible(next, key) && available.includes(key)
  if (!available.some(key => metricIsVisible(next, key)) && available.length) next.visibility[available[0]] = true
  return {
    ...state, appearance: next, routeAppearance: { ...routeOf(route), privacyTrimMeters: state.routeAppearance.privacyTrimMeters },
    character: characterOf(character), characterPositionExplicit: character ? true : undefined, photoPreferences: photoOf(photo), preferredFormat: format,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function cleanModelName(value: string) {
  return value.trim().slice(0, 48)
}

function parseStyle(value: unknown): Style | null {
  if (!isRecord(value) || !isAppearance(value.appearance) || !isRecord(value.route)
    || !isPhotoAdjustments(value.photo) || (value.character !== null && !isCharacter(value.character))
    || (value.format !== 'transparent' && value.format !== 'story' && value.format !== 'feed')) return null
  const route = { ...value.route, privacyTrimMeters: 0 }
  if (!isRouteAppearance(route)) return null
  const appearance = appearanceOf(value.appearance)
  if (!compatibleTextColors[appearance.template].includes(appearance.textColor)
    || !Object.hasOwn(accentColors, appearance.accentColor)) return null
  return { appearance, route: routeOf(route), photo: photoOf(value.photo), character: characterOf(value.character), format: value.format }
}

export function parseModels(raw: string): SavedModel[] {
  if (raw.length > 100_000) throw new Error('A biblioteca excede o tamanho permitido.')
  const data: unknown = JSON.parse(raw)
  if (!isRecord(data) || data.version !== VERSION || !Array.isArray(data.models) || data.models.length > MODEL_LIMIT) {
    throw new Error('A versão ou o tamanho da biblioteca é incompatível.')
  }
  const ids = new Set<string>()
  return data.models.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(entry.id)
      || ids.has(entry.id) || typeof entry.name !== 'string' || !cleanModelName(entry.name)) throw new Error('Modelo inválido.')
    const style = parseStyle(entry.style)
    if (!style) throw new Error('A configuração visual de um modelo é inválida.')
    ids.add(entry.id)
    return { id: entry.id, name: cleanModelName(entry.name), style }
  })
}

export function readModels(storage: Pick<Storage, 'getItem'>): SavedModel[] {
  const raw = storage.getItem(MODELS_KEY)
  return raw === null ? [] : parseModels(raw)
}

export function writeModels(storage: Pick<Storage, 'setItem'>, models: SavedModel[]) {
  const clean = parseModels(JSON.stringify({ version: VERSION, models }))
  storage.setItem(MODELS_KEY, JSON.stringify({ version: VERSION, models: clean }))
}
