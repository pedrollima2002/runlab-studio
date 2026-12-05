import { useEffect, useState, type FormEvent } from 'react'
import { useAccount } from './account.tsx'
import type { ExportFormat } from './export-engine.ts'
import { uniqueModelName, planModelImport } from './model-sync.ts'
import { ModelPreview } from './model-library.tsx'
import type { EditorState } from './studio-config.ts'
import { captureModelStyle, cleanModelName, MODEL_LIMIT, parseModels, readModels, type SavedModel } from './studio-models.ts'
import { cloudError, supabase } from './supabase.ts'

type Props = { state: EditorState; format: ExportFormat; disabled: boolean; onApply: (model: SavedModel) => void }
type CloudModel = SavedModel & { revision: number }

export function CloudModelLibrary(props: Props) {
  const { user } = useAccount()
  const [open, setOpen] = useState(false)
  if (!user) return null
  return <details className="panel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Modelos na conta</summary>
    {open && <div className="group-body"><OwnedModels key={user.id} owner={user.id} {...props} /></div>}
  </details>
}

function OwnedModels({ owner, state, format, disabled, onApply }: Props & { owner: string }) {
  const [models, setModels] = useState<CloudModel[] | null>(null)
  const [local, setLocal] = useState<SavedModel[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [rename, setRename] = useState<CloudModel | null>(null)
  const [status, setStatus] = useState('')
  const full = (models?.length ?? 0) >= MODEL_LIMIT
  const locked = busy || disabled || models === null

  useEffect(() => {
    if (!supabase) return
    const controller = new AbortController()
    void supabase.from('visual_models').select('id,name,style,revision').eq('owner_id', owner).order('name').limit(MODEL_LIMIT)
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (controller.signal.aborted) return
        if (error) { setStatus(cloudError(error, 'Não foi possível carregar os modelos da conta.')); return }
        try {
          const rows = parseModels(JSON.stringify({ version: 1, models: data }))
          setModels(rows.map((row, index) => ({ ...row, revision: data[index].revision as number })))
        } catch {
          setStatus('A biblioteca da conta contém um modelo incompatível.')
        }
      })
    return () => controller.abort()
  }, [owner, revision])

  async function operation(work: () => Promise<string>) {
    if (locked) return
    setBusy(true); setStatus('')
    try { setStatus(await work()) }
    catch (error) { setStatus(cloudError(error, 'Não foi possível salvar a alteração na conta. Os modelos locais permanecem disponíveis.')) }
    finally {
      setBusy(false)
      setModels(null)
      setRevision(value => value + 1)
    }
  }

  async function insert(entries: SavedModel[]) {
    if (!supabase) throw new Error('Serviço indisponível')
    const { error } = await supabase.from('visual_models').insert(entries.map(({ id, name, style }) => ({ owner_id: owner, id, name, style })))
    if (error) throw error
  }

  async function change(model: CloudModel, update?: Partial<Pick<SavedModel, 'style' | 'name'>>) {
    if (!supabase) throw new Error('Serviço indisponível')
    const table = supabase.from('visual_models')
    const query = update ? table.update(update) : table.delete()
    const result = await query.eq('owner_id', owner).eq('id', model.id).eq('revision', model.revision).select('id').maybeSingle()
    if (result.error) throw result.error
    return !!result.data
  }

  const conflict = 'O modelo mudou em outro dispositivo. Confira a versão atual antes de tentar novamente.'
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = cleanModelName(name)
    if (!cleaned) { setStatus('Informe um nome para o modelo.'); return }
    void operation(async () => {
      if (rename) {
        if (!await change(rename, { name: cleaned })) { setRename(null); return conflict }
      } else await insert([{ id: crypto.randomUUID(), name: cleaned, style: captureModelStyle(state, format) }])
      setName(''); setRename(null)
      return rename ? 'Modelo da conta renomeado.' : 'Modelo salvo na conta.'
    })
  }

  function showLocal() {
    try { setLocal(readModels(window.localStorage)); setSelected([]) }
    catch { setStatus('O armazenamento local não está disponível. Os modelos da conta continuam acessíveis.') }
  }

  return <div className="model-library">
    <p className="field-help">Somente o visual é sincronizado. Seus modelos locais continuam disponíveis separadamente.</p>
    {models === null ? <button className="button" type="button" onClick={() => { setStatus(''); setRevision(value => value + 1) }}>Recarregar modelos da conta</button> : <>
      <form className="model-form" onSubmit={save}>
        <label className="field">Nome do modelo na conta<input maxLength={48} required value={name} disabled={locked} onChange={event => setName(event.target.value)} /></label>
        <button className="button primary" type="submit" disabled={locked || (full && !rename)}>{rename ? 'Salvar novo nome na conta' : 'Salvar modelo na conta'}</button>
        {rename && <button className="button" type="button" disabled={locked} onClick={() => { setName(''); setRename(null) }}>Cancelar renomeação</button>}
      </form>
      {full && <p className="field-help">Limite de {MODEL_LIMIT} modelos na conta.</p>}
      <ul className="model-grid">{models.map(model => <li className="model-card" key={model.id}>
        <h3>{model.name}</h3>
        <ModelPreview model={model} />
        <button className="button primary" disabled={locked} type="button" onClick={() => { onApply(model); setStatus('Modelo da conta aplicado.') }}>Aplicar modelo da conta</button>
        <div className="model-actions">
          <button className="button" disabled={locked} type="button" onClick={() => { setRename(model); setName(model.name) }}>Renomear</button>
          <button className="button" disabled={locked || full} type="button" onClick={() => void operation(async () => {
            await insert([{ ...model, id: crypto.randomUUID(), name: uniqueModelName(model.name, models, 'cópia') }])
            return 'Modelo duplicado na conta.'
          })}>Duplicar</button>
          <button className="button" disabled={locked} type="button" onClick={() => {
            if (window.confirm(`Atualizar o estilo de “${model.name}” com a edição atual?`)) void operation(async () =>
              await change(model, { style: captureModelStyle(state, format) }) ? 'Modelo da conta atualizado.' : conflict)
          }}>Atualizar</button>
          <button className="button danger-button" disabled={locked} type="button" onClick={() => {
            if (window.confirm(`Excluir “${model.name}” da conta?`)) void operation(async () => {
              const deleted = await change(model)
              if (rename?.id === model.id) { setName(''); setRename(null) }
              return deleted ? 'Modelo removido da conta.' : conflict
            })
          }}>Excluir</button>
        </div>
      </li>)}</ul>
      {!local && <button className="button" type="button" disabled={locked || full} onClick={showLocal}>Escolher modelos locais para copiar</button>}
      {local && <fieldset className="customization-stack" disabled={locked}>
        <legend>Copiar modelos deste navegador</legend>
        <p>Escolha quais modelos enviar. Cópias com nomes em conflito ganham um sufixo. Versões existentes na conta permanecem preservadas.</p>
        {local.length ? <div className="metric-toggles">{local.map(model => <label key={model.id}>
          <input type="checkbox" checked={selected.includes(model.id)} onChange={event => setSelected(event.target.checked
            ? [...selected, model.id] : selected.filter(id => id !== model.id))} />{model.name}
        </label>)}</div> : <p>Nenhum modelo local disponível.</p>}
        <div className="draft-actions">
          <button className="button primary" type="button" disabled={full || !selected.length} onClick={() => void operation(async () => {
            const plan = planModelImport(local.filter(model => selected.includes(model.id)), models)
            if (plan.additions.length) await insert(plan.additions)
            setLocal(null); setSelected([])
            return `${plan.additions.length} copiados, ${plan.renamed} renomeados e ${plan.skipped} mantidos sem nova cópia.`
          })}>Copiar selecionados para a conta</button>
          <button className="button" type="button" onClick={() => { setLocal(null); setSelected([]) }}>Continuar sem copiar</button>
        </div>
      </fieldset>}
    </>}
    {status && <p role="status">{status}</p>}
  </div>
}
