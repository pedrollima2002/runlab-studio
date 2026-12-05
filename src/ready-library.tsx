import { Sticker } from './preview.tsx'
import { readyAppearance, readyModels, type ReadyModel } from './ready-models.ts'
import type { StickerData } from './sticker-data.ts'
import { metricIsVisible, type Appearance, type MetricKey } from './studio-config.ts'

export function ReadyLibrary({ appearance, data, available, routeAvailable, intervalsAvailable, onApply, onReset }: {
  appearance: Appearance
  data: StickerData
  available: MetricKey[]
  routeAvailable: boolean
  intervalsAvailable: boolean
  onApply: (preset: ReadyModel) => void
  onReset: () => void
}) {
  return <div className="model-library">
    <ul className="model-grid ready-grid">{(Object.keys(readyModels) as ReadyModel[]).map(key => {
      const model = readyModels[key]
      const style = readyAppearance(appearance, key, available)
      const unavailable = key === 'route' && !routeAvailable ? 'Importe uma atividade com percurso GPS.'
        : key === 'intervals' && !intervalsAvailable ? 'Crie uma figurinha dos tiros em Análises.' : ''
      return <li className="model-card" key={key}>
        <h3>{model.name}</h3>
        <Sticker animate={false} template={style.template} format={model.format}
          appearance={{ ...style, mode: model.format === 'transparent' ? 'transparent' : 'full' }}
          data={{ ...data, character: null, metrics: data.metrics.filter(metric => metricIsVisible(style, metric.key)),
            route: key === 'route' && data.route ? { ...data.route, appearance: { ...data.route.appearance, visible: true } } : data.route }} />
        <p className="field-help">{unavailable || (data.muscleGroups ? 'Exercícios, séries e grupos musculares' : key === 'performance' && available.includes('speed') ? 'Velocidade em destaque' : model.description)}</p>
        <button type="button" className="button" disabled={Boolean(unavailable)} aria-pressed={appearance.preset === key} onClick={() => onApply(key)}>
          Aplicar {model.name}
        </button>
      </li>
    })}</ul>
    {appearance.preset && <button type="button" className="button" onClick={onReset}>Voltar ao layout do template</button>}
  </div>
}
