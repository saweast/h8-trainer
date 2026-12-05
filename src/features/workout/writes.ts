import type { MutationFunctionContext, QueryClient } from '@tanstack/react-query'
import type { TablesUpdate } from '@/lib/db.types'
import { supabase } from '@/lib/supabase'
import type { ExerciseFeedbackPatch, Workout, WorkoutExercise, WorkoutSet } from './api'

/*
 * The server side of editing a workout: every write is a mutation with a key, so its function is
 * found again after a reload. Writes made offline (or stuck on a weak signal) are saved with the
 * query cache (src/lib/queryClient.ts) and sent, in order, once the network is back. That is why
 * this module loads with the app, not with the lazy workout screen.
 */

// Keys --------------------------------------------------------------------------------------

export const workoutKey = (id: string) => ['workout', id] as const
export const activeWorkoutKey = (athleteId: string | undefined) => ['active-workout', athleteId] as const
export const recentWorkoutsKey = (athleteId: string | undefined) => ['recent-workouts', athleteId] as const

export const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position

/** A workout left without changes this long is finished automatically (also on the server). */
export const AUTO_FINISH_IDLE_MS = 30 * 60_000
export const workoutScope = (workoutId: string) => `workout:${workoutId}`

/** A write that reached the server but changed nothing: the row is gone or not ours anymore. */
export class NotSavedError extends Error {
  constructor(what: string) {
    super(`${what}: nothing was saved`)
    this.name = 'NotSavedError'
  }
}

/**
 * Retry while the request gets no answer (weak signal in the gym): the set must not be lost, so
 * there is no limit. The wait grows to 30 s between tries, and while the phone is offline the
 * queue pauses instead of counting tries. A refusal from the database won't change: no retry,
 * except an expired session, which is refreshed by the next try.
 */
export function retryWrite(failures: number, error: unknown) {
  if (error instanceof NotSavedError) return false
  const code = (error as { code?: string } | null)?.code
  if (!code) return true
  if (code === 'PGRST301' || code === 'PGRST303') return failures < 3
  return false
}

/** Awaits an update/delete with `.select('id')` and fails unless it touched at least one row. */
export async function expectRows(
  request: PromiseLike<{ data: unknown[] | null; error: unknown }>,
  what: string,
): Promise<void> {
  const { data, error } = await request
  if (error) throw error
  if (!data?.length) throw new NotSavedError(what)
}

// Local edits per workout, so a live refetch that started before an edit doesn't undo it.
export const localEdits = new Map<string, number>()
export const bumpLocalEdits = (workoutId: string) => localEdits.set(workoutId, (localEdits.get(workoutId) ?? 0) + 1)

/** Writes for this workout still queued or in flight. */
export function pendingWrites(queryClient: QueryClient, workoutId: string) {
  return queryClient.isMutating({ predicate: (m) => m.options.scope?.id === workoutScope(workoutId) })
}

const WORKOUT_SELECT = `id, athlete_id, title, started_at, finished_at, notes, template_id, program_id, membership_id, created_by, group_id, last_activity_at, paused_s, resumed_by,
  workout_exercises (id, exercise_id, position, notes, difficulty, athlete_feedback, superset,
    sets (id, workout_exercise_id, position, weight_kg, reps, is_warmup, is_drop, rpe, completed_at))`

/** The workout doesn't exist (deleted) or isn't visible to me. */
export class WorkoutGoneError extends Error {
  constructor() {
    super('workout not found')
    this.name = 'WorkoutGoneError'
  }
}

/** Workouts finished from this screen (vs. by the other device or automatically). */
export const finishedHere = new Set<string>()

export async function fetchWorkout(id: string): Promise<Workout> {
  const { data, error } = await supabase!.from('workouts').select(WORKOUT_SELECT).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new WorkoutGoneError()
  return {
    id: data.id,
    athleteId: data.athlete_id,
    title: data.title,
    startedAt: data.started_at,
    finishedAt: data.finished_at,
    notes: data.notes,
    templateId: data.template_id,
    programId: data.program_id,
    membershipId: data.membership_id,
    createdBy: data.created_by,
    groupId: data.group_id,
    lastActivityAt: data.last_activity_at,
    pausedS: data.paused_s,
    resumedBy: data.resumed_by,
    exercises: data.workout_exercises
      .map((we) => ({
        id: we.id,
        exerciseId: we.exercise_id,
        position: we.position,
        notes: we.notes,
        difficulty: we.difficulty,
        athleteFeedback: we.athlete_feedback,
        superset: we.superset,
        sets: we.sets
          .map((s) => ({
            id: s.id,
            workoutExerciseId: s.workout_exercise_id,
            position: s.position,
            weightKg: Number(s.weight_kg),
            reps: s.reps,
            isWarmup: s.is_warmup,
            isDrop: s.is_drop,
            rpe: s.rpe === null ? null : Number(s.rpe),
            completedAt: s.completed_at,
          }))
          .sort(byPosition),
      }))
      .sort(byPosition),
  }
}

export type SetPatch = Partial<Pick<WorkoutSet, 'weightKg' | 'reps' | 'isWarmup' | 'rpe' | 'completedAt'>>

export function toSetRow(s: WorkoutSet) {
  return {
    id: s.id,
    workout_exercise_id: s.workoutExerciseId,
    position: s.position,
    weight_kg: s.weightKg,
    reps: s.reps,
    is_warmup: s.isWarmup,
    is_drop: s.isDrop,
    rpe: s.rpe,
    completed_at: s.completedAt,
  }
}

// Writes ------------------------------------------------------------------------------------

export const writeKey = (kind: WriteKind) => ['workout-write', kind] as const

type WithWorkout<T> = T & { workoutId: string }

export interface WriteVariables {
  insertExercise: WithWorkout<{ we: WorkoutExercise }>
  deleteExercise: WithWorkout<{ workoutExerciseId: string }>
  insertSet: WithWorkout<{ set: WorkoutSet }>
  insertDrop: WithWorkout<{ set: WorkoutSet; afterSetId: string }>
  patchSet: WithWorkout<{ setId: string; patch: SetPatch }>
  patchExercise: WithWorkout<{ id: string; patch: ExerciseFeedbackPatch }>
  patchSuperset: WithWorkout<{ id: string; superset: number | null }>
  deleteSets: WithWorkout<{ setIds: string[] }>
  finish: WithWorkout<{ title: string }>
}
export type WriteKind = keyof WriteVariables

export interface FinishResult {
  athleteId: string
  savedSets: number
  doneHere: number
}

type WriteFns = {
  [K in WriteKind]: (v: WriteVariables[K], ctx: MutationFunctionContext) => Promise<K extends 'finish' ? FinishResult : void>
}

const writeFns: WriteFns = {
  insertExercise: async ({ workoutId, we }) => {
    // Upserts that ignore duplicates: a retry after a lost response must not fail on the same id.
    const { error } = await supabase!
      .from('workout_exercises')
      .upsert(
        { id: we.id, workout_id: workoutId, exercise_id: we.exerciseId, position: we.position, superset: we.superset },
        { onConflict: 'id', ignoreDuplicates: true },
      )
    if (error) throw error
    if (we.sets.length) {
      const { error: setsError } = await supabase!
        .from('sets')
        .upsert(we.sets.map(toSetRow), { onConflict: 'id', ignoreDuplicates: true })
      if (setsError) throw setsError
    }
  },

  deleteExercise: async ({ workoutExerciseId }) => {
    await expectRows(supabase!.from('workout_exercises').delete().eq('id', workoutExerciseId).select('id'), 'delete exercise')
  },

  insertSet: async ({ set }) => {
    const { error } = await supabase!.from('sets').upsert(toSetRow(set), { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw error
  },

  // One call: the drop goes in after its chain and the sets below move down (safe to retry).
  insertDrop: async ({ set, afterSetId }) => {
    const { error } = await supabase!.rpc('add_drop_set', {
      p_id: set.id,
      p_after: afterSetId,
      p_weight_kg: set.weightKg,
      p_reps: set.reps,
    })
    if (error) throw error
  },

  patchSet: async ({ setId, patch }) => {
    const row: TablesUpdate<'sets'> = {}
    if (patch.weightKg !== undefined) row.weight_kg = patch.weightKg
    if (patch.reps !== undefined) row.reps = patch.reps
    if (patch.isWarmup !== undefined) row.is_warmup = patch.isWarmup
    if (patch.rpe !== undefined) row.rpe = patch.rpe
    if (patch.completedAt !== undefined) row.completed_at = patch.completedAt
    await expectRows(supabase!.from('sets').update(row).eq('id', setId).select('id'), 'update set')
  },

  patchExercise: async ({ id, patch }) => {
    const row: TablesUpdate<'workout_exercises'> = {}
    if (patch.difficulty !== undefined) row.difficulty = patch.difficulty
    if (patch.athleteFeedback !== undefined) row.athlete_feedback = patch.athleteFeedback?.trim() || null
    await expectRows(supabase!.from('workout_exercises').update(row).eq('id', id).select('id'), 'exercise feedback')
  },

  patchSuperset: async ({ id, superset }) => {
    await expectRows(supabase!.from('workout_exercises').update({ superset }).eq('id', id).select('id'), 'superset')
  },

  deleteSets: async ({ setIds }) => {
    await expectRows(supabase!.from('sets').delete().in('id', setIds).select('id'), 'delete set')
  },

  // Queued behind every edit above, so the server already has all of them. The server decides
  // what was done: a stale screen (the other device) can't drop sets it hasn't seen yet.
  finish: async ({ workoutId, title }, { client }) => {
    const before = client.getQueryData<Workout>(workoutKey(workoutId))
    const doneHere = before?.exercises.flatMap((e) => e.sets).filter((s) => s.completedAt).length ?? 0
    finishedHere.add(workoutId)
    const { data, error } = await supabase!.rpc('finish_workout', { p_workout: workoutId, p_title: title })
    if (error) throw error
    const result = data[0]
    if (!result?.finished_at) throw new NotSavedError('finish workout')
    const saved = await fetchWorkout(workoutId)
    if (!saved.finishedAt) throw new NotSavedError('finish workout')
    bumpLocalEdits(workoutId)
    client.setQueryData(workoutKey(workoutId), saved)
    return { athleteId: saved.athleteId, savedSets: result.completed_sets, doneHere }
  },
}

/** Everything a finished workout counts in (also after it is continued: it counts no more). */
export function invalidateAfterFinish(client: QueryClient, athleteId: string) {
  void client.invalidateQueries({ queryKey: activeWorkoutKey(athleteId) })
  void client.invalidateQueries({ queryKey: recentWorkoutsKey(athleteId) })
  void client.invalidateQueries({ queryKey: ['exercise-records', athleteId] })
  void client.invalidateQueries({ queryKey: ['last-performance', athleteId] })
  void client.invalidateQueries({ queryKey: ['workouts-range', athleteId] })
  void client.invalidateQueries({ queryKey: ['plan-facts'] })
  void client.invalidateQueries({ queryKey: ['plan-next-slot'] })
  void client.invalidateQueries({ queryKey: ['exercise-sessions', athleteId] })
  void client.invalidateQueries({ queryKey: ['achievements', athleteId] })
  void client.invalidateQueries({ queryKey: ['streak', athleteId] })
}

/** On a refusal: reload the workout so the screen matches the server. */
export function reloadAfterRefusal(client: QueryClient, workoutId: string) {
  void client.invalidateQueries({ queryKey: workoutKey(workoutId) })
}

/** Registers every write by key, so writes restored after a reload can run without the screen. */
export function registerWorkoutWrites(client: QueryClient) {
  for (const kind of Object.keys(writeFns) as WriteKind[]) {
    client.setMutationDefaults(writeKey(kind), {
      mutationFn: writeFns[kind] as (v: unknown, ctx: MutationFunctionContext) => Promise<unknown>,
      retry: retryWrite,
      onError: (_error, variables) => reloadAfterRefusal(client, (variables as { workoutId: string }).workoutId),
      onSuccess:
        kind === 'finish' ? (data) => invalidateAfterFinish(client, (data as FinishResult).athleteId) : undefined,
    })
  }
}
