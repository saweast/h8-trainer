import { format } from 'date-fns'
import { BODY_METRICS, type BodyEntry } from './body'
import type { CsvValue } from './csv'
import { isToFailure } from './failure'

// Plain-data shapes of what the export fetches; kept free of Supabase types so they're easy to test.

export interface ExportSet {
  position: number
  weightKg: number
  reps: number
  isWarmup: boolean
  isDrop: boolean
  rpe: number | null
  completedAt: string | null
}

export interface ExportExercise {
  position: number
  notes: string | null
  exercise: { slug: string | null; name: string }
  sets: ExportSet[]
}

export interface ExportWorkout {
  id: string
  title: string
  startedAt: string
  finishedAt: string | null
  notes: string | null
  createdBy: string | null
  exercises: ExportExercise[]
}

export type WorkoutColumn =
  | 'date'
  | 'start'
  | 'end'
  | 'workout'
  | 'exercise'
  | 'set'
  | 'weight'
  | 'reps'
  | 'warmup'
  | 'drop'
  | 'failure'
  | 'exerciseNotes'
  | 'workoutNotes'
  | 'loggedBy'

export const WORKOUT_COLUMNS: WorkoutColumn[] = [
  'date',
  'start',
  'end',
  'workout',
  'exercise',
  'set',
  'weight',
  'reps',
  'warmup',
  'drop',
  'failure',
  'exerciseNotes',
  'workoutNotes',
  'loggedBy',
]

/**
 * One row per completed set, oldest workout first, exercises and sets in their order. Planned
 * sets that were never done are left out. `set` counts working sets (warm-ups are numbered
 * separately with a "W" prefix); a drop keeps its parent set's number with a letter.
 */
export function workoutSetRows(
  workouts: ExportWorkout[],
  opts: {
    /** The athlete's own account: anything logged by someone else counts as the trainer's. */
    athleteUserId: string | null
    exerciseName: (exercise: { slug: string | null; name: string }) => string
    untitled: string
    loggedBySelf: string
    loggedByTrainer: string
  },
): CsvValue[][] {
  const rows: CsvValue[][] = []
  const sorted = [...workouts].filter((w) => w.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  for (const w of sorted) {
    const start = new Date(w.startedAt)
    const end = w.finishedAt ? new Date(w.finishedAt) : null
    const loggedBy = w.createdBy !== null && w.createdBy === opts.athleteUserId ? opts.loggedBySelf : opts.loggedByTrainer
    for (const ex of [...w.exercises].sort((a, b) => a.position - b.position)) {
      let working = 0
      let warmups = 0
      let drops = 0
      for (const s of [...ex.sets].sort((a, b) => a.position - b.position)) {
        if (!s.completedAt) continue
        let label: string
        if (s.isWarmup) label = `W${++warmups}`
        else if (s.isDrop) label = `${Math.max(working, 1)}${String.fromCharCode(97 + drops++)}`
        else {
          label = String(++working)
          drops = 0
        }
        rows.push([
          format(start, 'yyyy-MM-dd'),
          format(start, 'HH:mm'),
          end ? format(end, 'HH:mm') : null,
          w.title || opts.untitled,
          opts.exerciseName(ex.exercise),
          label,
          s.weightKg,
          s.reps,
          s.isWarmup,
          s.isDrop,
          !s.isWarmup && !s.isDrop && isToFailure(s),
          ex.notes,
          w.notes,
          loggedBy,
        ])
      }
    }
  }
  return rows
}

export const BODY_COLUMNS = ['date', ...BODY_METRICS.map((m) => m.key), 'notes'] as const

/** One row per measurement, oldest first; empty cells for metrics that weren't measured. */
export function bodyRows(entries: BodyEntry[]): CsvValue[][] {
  return [...entries]
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
    .map((e) => [e.measuredAt, ...BODY_METRICS.map((m) => e[m.key]), e.notes])
}

/** "h8-workouts-anna-2026-12-01.csv": a file name safe on every OS. */
export function exportFileName(kind: string, who: string, today: Date): string {
  const slug = who
    .toLocaleLowerCase('uk')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return ['h8', kind, slug, format(today, 'yyyy-MM-dd')].filter(Boolean).join('-') + '.csv'
}
