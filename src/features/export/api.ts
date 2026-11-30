import type { ExportWorkout } from '@/lib/dataExport'
import { supabase } from '@/lib/supabase'

const PAGE = 200

interface WorkoutRow {
  id: string
  title: string | null
  started_at: string
  finished_at: string | null
  notes: string | null
  created_by: string | null
  workout_exercises: {
    position: number
    notes: string | null
    exercises: { slug: string | null; name: string } | null
    sets: {
      position: number
      weight_kg: number | string
      reps: number
      is_warmup: boolean
      is_drop: boolean
      rpe: number | string | null
      completed_at: string | null
    }[]
  }[]
}

/**
 * Every finished workout of one athlete with exercises and sets, oldest first, fetched page by
 * page. Row-level security decides what comes back: the athlete themself or their trainer.
 */
export async function fetchExportWorkouts(athleteId: string): Promise<ExportWorkout[]> {
  const out: ExportWorkout[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!
      .from('workouts')
      .select(
        'id, title, started_at, finished_at, notes, created_by, workout_exercises(position, notes, exercises(slug, name), sets(position, weight_kg, reps, is_warmup, is_drop, rpe, completed_at))',
      )
      .eq('athlete_id', athleteId)
      .not('finished_at', 'is', null)
      .order('started_at')
      .order('id')
      .range(from, from + PAGE - 1)
      .returns<WorkoutRow[]>()
    if (error) throw error
    for (const w of data) {
      out.push({
        id: w.id,
        title: w.title ?? '',
        startedAt: w.started_at,
        finishedAt: w.finished_at,
        notes: w.notes,
        createdBy: w.created_by,
        exercises: w.workout_exercises.map((we) => ({
          position: we.position,
          notes: we.notes,
          exercise: we.exercises ?? { slug: null, name: '' },
          sets: we.sets.map((s) => ({
            position: s.position,
            weightKg: Number(s.weight_kg),
            reps: s.reps,
            isWarmup: s.is_warmup,
            isDrop: s.is_drop,
            rpe: s.rpe === null ? null : Number(s.rpe),
            completedAt: s.completed_at,
          })),
        })),
      })
    }
    if (data.length < PAGE) break
  }
  return out
}
