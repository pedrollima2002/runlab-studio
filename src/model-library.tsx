import { useState, type FormEvent } from 'react'
import { Sticker } from './preview.tsx'
import type { StickerData } from './sticker-data.ts'
import { captureModelStyle, cleanModelName, MODEL_LIMIT, readModels, writeModels, type SavedModel } from './studio-models.ts'
import type { EditorState } from './studio-config.ts'
import type { ExportFormat } from './export-engine.ts'

const sample: StickerData = { title: 'Prévia do modelo', metrics: [
  { key: 'distance', label: 'Distância', value: '5,00', unit: 'km' },
  { key: 'duration', label: 'Tempo', value: '25:00', unit: '' },
  { key: 'pace', label: 'Ritmo médio', value: '5:00', unit: 'min/km' },
  { key: 'heartRate', label: 'FC média', value: '150', unit: 'bpm' },
  { key: 'elevation', label: 'Elevação', value: '32', unit: 'm' },
] }

export function ModelPreview({ model }: { model: SavedModel }) {
  return <Sticker animate={false} template={model.style.appearance.template} format={model.style.format}
          appearance={{ ...model.style.appearance, mode: model.style.format === 'transparent' ? 'transparent' : 'full' }}
          data={{ ...sample, character: model.style.character, metrics: sample.metrics.filter(metric => model.style.appearance.visibility[metric.key]) }} />
}

function initialLibrary() {
  try { return { models: readModels(window.localStorage), blocked: false } }
  catch { return { models: [], blocked: true } }
}

export function ModelLibrary({ state, format, disabled, onApply }: {
  state: EditorState; format: ExportFormat; disabled: boolean; onApply: (model: SavedModel) => void
}) {
  const [library, setLibrary] = useState(initialLibrary)
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const full = library.models.length >= MODEL_LIMIT

  function commit(change: (models: SavedModel[]) => SavedModel[], success: string) {
    try {
      const models = change(readModels(window.localStorage))
      writeModels(window.localStorage, models)
      setLibrary({ models, blocked: false })
      setMessage(success)
      return true
    } catch {
      setMessage('Não foi possível salvar a alteração. Confira o espaço e o acesso ao armazenamento do navegador.')
      return false
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = cleanModelName(name)
    if (!cleaned) { setMessage('Informe um nome para o modelo.'); return }
    const saved = renaming
      ? commit(models => models.map(model => model.id === renaming ? { ...model, name: cleaned } : model), 'Modelo renomeado.')
      : commit(models => [...models, { id: crypto.randomUUID(), name: cleaned, style: captureModelStyle(state, format) }], 'Modelo salvo neste navegador.')
    if (saved) { setName(''); setRenaming(null) }
  }

  return <div className="model-library">
    <p className="field-help">Modelos guardam somente o estilo. Ficam neste navegador e podem ser perdidos se você apagar seus dados locais.</p>
    {library.blocked ? <p className="field-error">Biblioteca indisponível. Confira se o armazenamento local está acessível e recarregue a página.</p> : <>
      <form onSubmit={submit} className="model-form">
        <label className="field">Nome do modelo<input value={name} onChange={event => setName(event.target.value)} maxLength={48} required disabled={disabled || (full && !renaming)} /></label>
        <button type="submit" className="button" disabled={disabled || (full && !renaming)}>{renaming ? 'Salvar nome' : 'Salvar como modelo'}</button>
        {renaming && <button type="button" className="button" onClick={() => { setRenaming(null); setName('') }}>Cancelar renomeação</button>}
      </form>
      {full && <p className="field-help">Limite de {MODEL_LIMIT} modelos atingido.</p>}
      {library.models.length > 0 && <ul className="model-grid">{library.models.map(model => <li className="model-card" key={model.id}>
        <h3>{model.name}</h3>
        <ModelPreview model={model} />
        <button type="button" className="button primary" disabled={disabled} onClick={() => { onApply(model); setMessage(`Modelo “${model.name}” aplicado.`) }}>Aplicar</button>
        <div className="model-actions">
          <button type="button" className="button" disabled={disabled} onClick={() => { setRenaming(model.id); setName(model.name) }}>Renomear</button>
          <button type="button" className="button" disabled={disabled || full} onClick={() => commit(models => [...models, {
            ...model, id: crypto.randomUUID(), name: `${model.name.slice(0, 40)} (cópia)`,
          }], 'Modelo duplicado.')}>Duplicar</button>
          <button type="button" className="button" disabled={disabled} onClick={() => {
            if (window.confirm(`Atualizar o estilo salvo de “${model.name}” com a edição atual?`)) {
              commit(models => models.map(entry => entry.id === model.id ? { ...entry, style: captureModelStyle(state, format) } : entry), 'Modelo atualizado.')
            }
          }}>Atualizar</button>
          <button type="button" className="button danger-button" disabled={disabled} onClick={() => {
            if (window.confirm(`Excluir o modelo “${model.name}”?`) && commit(models => models.filter(entry => entry.id !== model.id), 'Modelo excluído.') && renaming === model.id) {
              setRenaming(null)
              setName('')
            }
          }}>Excluir</button>
        </div>
      </li>)}</ul>}
    </>}
    <p className="field-help" role="status">{message}</p>
  </div>
}
