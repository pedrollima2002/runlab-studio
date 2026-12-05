import { MODEL_LIMIT, type SavedModel } from './studio-models.ts'

function normalizedName(name: string) {
  return name.trim().toLocaleLowerCase('pt-BR')
}

export function uniqueModelName(name: string, models: SavedModel[], suffix: string) {
  const used = new Set(models.map(item => normalizedName(item.name)))
  if (!used.has(normalizedName(name))) return name
  for (let index = 1; index <= MODEL_LIMIT + 1; index++) {
    const ending = ` (${suffix}${index > 1 ? ` ${index}` : ''})`
    const candidate = name.slice(0, 48 - ending.length).trimEnd() + ending
    if (!used.has(normalizedName(candidate))) return candidate
  }
  throw new Error('Não foi possível escolher um nome disponível.')
}

export function planModelImport(local: SavedModel[], existing: SavedModel[]) {
  const additions: SavedModel[] = []
  let skipped = 0
  let renamed = 0
  for (const model of local) {
    const all = [...existing, ...additions]
    if (all.length >= MODEL_LIMIT || all.some(entry => entry.id === model.id
      || (normalizedName(entry.name) === normalizedName(model.name) && JSON.stringify(entry.style) === JSON.stringify(model.style)))) {
      skipped++
      continue
    }
    const name = uniqueModelName(model.name, all, 'local')
    if (name !== model.name) renamed++
    additions.push({ ...model, name })
  }
  return { additions, skipped, renamed }
}
