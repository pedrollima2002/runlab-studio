import { exercises, loadNumber, MAX_EXERCISES, MAX_SETS, muscleNames, muscles, repetitionNumber, summarizeWorkout, type Exercise, type Muscle, type Workout } from './sports.ts'

export function StrengthEditor({ workout, onChange }: { workout: Workout; onChange: (workout: Workout) => void }) {
  const summary = summarizeWorkout(workout)
  const setExercises = (exercises: Exercise[]) => onChange({ ...workout, exercises })
  const update = (index: number, exercise: Exercise) => setExercises(workout.exercises.map((current, i) => i === index ? exercise : current))
  return <div className="customization-stack strength-editor">
    <label className="field">Exercícios da biblioteca
      <select value="" disabled={workout.exercises.length >= MAX_EXERCISES} onChange={event => {
        const item = exercises[Number(event.target.value)]
        if (!event.target.value || !item) return
        const [name, primary, ...secondary] = item
        setExercises([...workout.exercises, { name, primary, secondary, unit: 'kg', sets: [{ reps: '', load: '' }] }])
      }}><option value="">Escolher exercício</option>{exercises.map(([name], index) => <option value={index} key={name}>{name}</option>)}</select>
    </label>
    <button className="button" type="button" disabled={workout.exercises.length >= MAX_EXERCISES} onClick={() =>
      setExercises([...workout.exercises, { name: '', primary: 'chest', secondary: [], unit: 'kg', sets: [{ reps: '', load: '' }] }])}>Adicionar exercício personalizado</button>
    {workout.exercises.map((exercise, index) => <fieldset className="strength-exercise" key={index}>
      <legend>Exercício {index + 1}</legend>
      <div className="field-grid">
        <label className="field">Nome do exercício<input maxLength={80} value={exercise.name} onChange={event => update(index, { ...exercise, name: event.target.value })} /></label>
        <label className="field">Grupo principal<select value={exercise.primary} onChange={event => {
          const primary = event.target.value as Muscle
          update(index, { ...exercise, primary, secondary: exercise.secondary.filter(group => group !== primary) })
        }}>{muscles.map(group => <option value={group} key={group}>{muscleNames[group]}</option>)}</select></label>
        <label className="field">Unidade da carga<select value={exercise.unit} onChange={event => update(index, { ...exercise, unit: event.target.value as Exercise['unit'] })}><option>kg</option><option>lb</option></select></label>
      </div>
      <fieldset className="metric-toggles"><legend>Grupos secundários</legend>{muscles.filter(group => group !== exercise.primary).map(group => <label key={group}>
        <input type="checkbox" checked={exercise.secondary.includes(group)} onChange={event => update(index, { ...exercise, secondary: event.target.checked
          ? [...exercise.secondary, group] : exercise.secondary.filter(item => item !== group) })} />{muscleNames[group]}
      </label>)}</fieldset>
      {exercise.sets.map((set, setIndex) => <div className="field-grid strength-set" key={setIndex}>
        <label className="field">Série {setIndex + 1} · Repetições<input inputMode="numeric" maxLength={4} value={set.reps}
          aria-invalid={!!set.reps && repetitionNumber(set.reps) === null}
          onChange={event => update(index, { ...exercise, sets: exercise.sets.map((item, i) => i === setIndex ? { ...set, reps: event.target.value } : item) })} /></label>
        <label className="field">Carga ({exercise.unit})<input inputMode="decimal" maxLength={9} value={set.load}
          aria-invalid={!!set.load && loadNumber(set.load) === null}
          onChange={event => update(index, { ...exercise, sets: exercise.sets.map((item, i) => i === setIndex ? { ...set, load: event.target.value } : item) })} /></label>
        {exercise.sets.length > 1 && <button className="button" type="button" onClick={() => update(index, { ...exercise, sets: exercise.sets.filter((_, i) => i !== setIndex) })}>Remover série {setIndex + 1}</button>}
      </div>)}
      <div className="draft-actions">
        <button className="button" type="button" disabled={exercise.sets.length >= MAX_SETS} onClick={() => update(index, { ...exercise, sets: [...exercise.sets, { reps: '', load: '' }] })}>Adicionar série</button>
        <button className="button danger-button" type="button" onClick={() => setExercises(workout.exercises.filter((_, i) => i !== index))}>Remover exercício</button>
      </div>
    </fieldset>)}
    <label className="field">Observações<textarea rows={3} maxLength={500} value={workout.notes} onChange={event => onChange({ ...workout, notes: event.target.value })} /></label>
    <p>{summary.exercises} exercícios · {summary.sets} séries registradas{summary.groups.length > 0 && ` · ${summary.groups.map(group => muscleNames[group]).join(', ')}`}</p>
    {summary.volume.some(entry => entry.calculated > 0) && <div><strong>Volume de carga registrado</strong><ul>
      {summary.volume.map((entry, index) => entry.calculated > 0 && <li key={index}>{entry.name || 'Exercício'} — {entry.total.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} {entry.unit} × repetições · {entry.calculated} séries com carga</li>)}
    </ul></div>}
    <p className="field-help">O mapa indica os grupos associados aos exercícios. Repetições devem ser inteiros positivos. A carga é opcional e o volume é separado por exercício e unidade.</p>
  </div>
}
