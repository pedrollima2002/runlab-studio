export const sportNames = { running: 'Corrida', cycling: 'Ciclismo', strength: 'Musculação' } as const
export type Sport = keyof typeof sportNames
export type EnduranceSport = Exclude<Sport, 'strength'>

export function importedSport(value: string | null): EnduranceSport | null {
  switch (value?.trim().toLowerCase()) {
    case 'running': return 'running'
    case 'biking':
    case 'cycling': return 'cycling'
    default: return null
  }
}

export function averageSpeedKmh(meters: number | null, seconds: number | null): number | null {
  if (!meters || !seconds || meters < 0 || seconds < 0) return null
  const speed = (meters / 1000) / (seconds / 3600)
  return Number.isFinite(speed) && speed > 0 ? speed : null
}

export const muscleNames = {
  chest: 'Peito', back: 'Costas', shoulders: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps',
  abs: 'Abdômen', quads: 'Quadríceps', hamstrings: 'Posteriores', glutes: 'Glúteos', calves: 'Panturrilhas',
} as const
export type Muscle = keyof typeof muscleNames
export const muscles = Object.keys(muscleNames) as Muscle[]

export const exercises = [
  ['Supino reto', 'chest', 'triceps', 'shoulders'],
  ['Supino inclinado', 'chest', 'shoulders', 'triceps'],
  ['Crucifixo', 'chest'],
  ['Agachamento', 'quads', 'glutes', 'hamstrings'],
  ['Leg press', 'quads', 'glutes'],
  ['Cadeira extensora', 'quads'],
  ['Mesa flexora', 'hamstrings'],
  ['Remada', 'back', 'biceps'],
  ['Puxada', 'back', 'biceps'],
  ['Rosca direta', 'biceps'],
  ['Tríceps na polia', 'triceps'],
  ['Desenvolvimento de ombros', 'shoulders', 'triceps'],
  ['Elevação lateral', 'shoulders'],
  ['Panturrilha', 'calves'],
] as const satisfies readonly (readonly [string, Muscle, ...Muscle[]])[]

export type TrainingSet = { reps: string; load: string }
export type Exercise = {
  name: string
  primary: Muscle
  secondary: Muscle[]
  unit: 'kg' | 'lb'
  sets: TrainingSet[]
}
export type Workout = { exercises: Exercise[]; notes: string }

export const emptyWorkout: Workout = { exercises: [], notes: '' }
export const MAX_EXERCISES = 30
export const MAX_SETS = 20

export function loadNumber(value: string): number | null {
  if (!/^\d{1,5}(?:[.,]\d{1,3})?$/.test(value.trim())) return null
  return Number(value.replace(',', '.'))
}

export function repetitionNumber(value: string): number | null {
  return /^\d{1,4}$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null
}

function exerciseUnit(unit: unknown): unit is Exercise['unit'] {
  return unit === 'kg' || unit === 'lb'
}

export function isWorkout(value: unknown): value is Workout {
  if (!value || typeof value !== 'object') return false
  const { notes, exercises } = value as Workout
  return typeof notes === 'string' && notes.length <= 500 && Array.isArray(exercises) && exercises.length <= MAX_EXERCISES
    && exercises.every(exercise => exercise && typeof exercise.name === 'string' && exercise.name.length <= 80
      && muscles.includes(exercise.primary) && Array.isArray(exercise.secondary)
      && exercise.secondary.length <= muscles.length && exercise.secondary.every(group => muscles.includes(group))
      && exerciseUnit(exercise.unit) && Array.isArray(exercise.sets) && exercise.sets.length > 0 && exercise.sets.length <= MAX_SETS
      && exercise.sets.every(set => set && typeof set.reps === 'string' && set.reps.length <= 4 && typeof set.load === 'string' && set.load.length <= 9))
}

export function summarizeWorkout(workout: Workout) {
  const groups = new Set<Muscle>()
  let valid = workout.exercises.length > 0
  let sets = 0
  const volume = workout.exercises.map(exercise => {
    if (exercise.name.trim()) {
      groups.add(exercise.primary)
      exercise.secondary.forEach(group => groups.add(group))
    } else valid = false
    let calculated = 0
    let total = 0
    for (const set of exercise.sets) {
      const reps = repetitionNumber(set.reps)
      const load = loadNumber(set.load)
      if (reps === null || (load === null && set.load.trim())) valid = false
      if (reps !== null && exercise.name.trim()) sets++
      if (reps !== null && load !== null) {
        calculated++
        total += reps * load
      }
    }
    return { total, calculated, name: exercise.name.trim(), unit: exercise.unit }
  })
  return { valid, groups: [...groups], sets, exercises: workout.exercises.filter(exercise => exercise.name.trim()).length, volume }
}

type ActivityShared = {
  id: string
  title: string
  date: string
  durationSeconds: number | null
  source: 'manual' | 'fit' | 'tcx'
  notes?: string
}

export type EnduranceMetrics = {
  distanceMeters: number
  heartRate: number | null
  elevation: number | null
  maximumHeartRate?: number | null
  descent?: number | null
  elapsedSeconds?: number | null
  timerSeconds?: number | null
  movingSeconds?: number | null
  timeBasis?: 'timer' | 'elapsed'
}

export type SportActivity = ActivityShared & (
  | { sport: 'running'; metrics: EnduranceMetrics & { paceSecondsPerKm: number; shots?: number } }
  | { sport: 'cycling'; metrics: EnduranceMetrics & { speedKmh: number; maximumSpeedKmh?: number | null; cadence?: number | null; power?: number | null } }
  | { sport: 'strength'; metrics: { exercises: Exercise[] } }
)
