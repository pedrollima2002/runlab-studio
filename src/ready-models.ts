import { selectTemplate, type Appearance, type EditorState, type MetricKey, type Template } from './studio-config.ts'

export const readyModels = {
  classic: { name: 'Clássico', description: 'Distância em destaque', template: 'Minimal', format: 'transparent' },
  performance: { name: 'Desempenho', description: 'Ritmo em destaque', template: 'Performance', format: 'story' },
  route: { name: 'Percurso GPS', description: 'Traçado real da atividade', template: 'Performance', format: 'story' },
  minimal: { name: 'Minimalista', description: 'Texto compacto para fotos', template: 'Minimal', format: 'transparent' },
  complete: { name: 'Resumo completo', description: 'Métricas disponíveis em uma única arte', template: 'Clean', format: 'feed' },
  intervals: { name: 'Intervalados', description: 'Barras por tiro e pace individual', template: 'Performance', format: 'story' },
} as const satisfies Record<string, { name: string; description: string; template: Template; format: EditorState['preferredFormat'] }>
export type ReadyModel = keyof typeof readyModels

export function isReadyModel(value: unknown): value is ReadyModel {
  return typeof value === 'string' && Object.hasOwn(readyModels, value)
}

export function readyAppearance(base: Appearance, preset: ReadyModel, available: MetricKey[]): Appearance {
  const preferred: MetricKey[] = ['distance', 'duration', 'pace']
  if (preset === 'performance' || preset === 'complete') preferred.push('heartRate')
  if (preset === 'complete') preferred.push('elevation')
  if (preset === 'minimal') preferred.splice(1, 1)
  const visible = preferred.filter(metric => available.includes(metric))
  if (!visible.length && available.length) visible.push(available[0])
  return {
    ...selectTemplate(base, readyModels[preset].template), preset,
    visibility: {
      distance: visible.includes('distance'), duration: visible.includes('duration'), pace: visible.includes('pace'),
      heartRate: visible.includes('heartRate'), elevation: visible.includes('elevation'),
    },
  }
}

export function applyReadyModel(state: EditorState, preset: ReadyModel, available: MetricKey[]): EditorState {
  return {
    ...state, appearance: readyAppearance(state.appearance, preset, available),
    preferredFormat: readyModels[preset].format,
    routeAppearance: preset === 'route' ? { ...state.routeAppearance, visible: true } : state.routeAppearance,
  }
}
