import { useMutation, useQuery, useQueryClient, type QueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { dropsAfter } from '@/lib/dropSets'
import type { ExerciseRecords } from '@/lib/records'
import { supabase } from '@/lib/supabase'
import { loneSupersets } from '@/lib/superset'
import type { PlannedSet, PreviousSet } from '@/lib/templatePrefill'
import {
  activeWorkoutKey,
  AUTO_FINISH_IDLE_MS,
  bumpLocalEdits,
  byPosition,
  expectRows,
  fetchWorkout,
  finishedHere,
  invalidateAfterFinish,
  localEdits,
  pendingWrites,
  recentWorkoutsKey,
  reloadAfterRefusal,
  retryWrite,
  workoutKey,
  WorkoutGoneError,
  workoutScope,
  writeKey,
  type FinishResult,
  type SetPatch,
  type WriteKind,
  type WriteVariables,
} from './writes'

export {
  activeWorkoutKey,
  AUTO_FINISH_IDLE_MS,
  finishedHere,
  NotSavedError,
  pendingWrites,
  recentWorkoutsKey,
  workoutKey,
  WorkoutGoneError,
} from './writes'

const newId = () => crypto.randomUUID()
/** How often an open workout re-reads the server, so trainer and client see each other's sets. */
const LIVE_SYNC_MS = 5_000

// Types -------------------------------------------------------------------------------------

export interface WorkoutSet {
  id: string
  workoutExerciseId: string
  position: number
  weightKg: number
  reps: number
  isWarmup: boolean
  /** Continues the set before it at a lower weight, without rest (src/lib/dropSets.ts). */
  isDrop: boolean
  /** RPE 1–10; the app only sets 10, "to failure" (src/lib/failure.ts). */
  rpe: number | null
  completedAt: string | null
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  position: number
  notes: string | null
  /** Client feedback: 1 easy · 2 ok · 3 hard. */
  difficulty: number | null
  athleteFeedback: string | null
  /** Neighbours with the same number form a superset (src/lib/superset.ts). */
  superset: number | null
  sets: WorkoutSet[]
}

export interface ExerciseFeedbackPatch {
  difficulty?: number | null
  athleteFeedback?: string | null
}

export interface Workout {
  id: string
  athleteId: string
  title: string
  startedAt: string
  finishedAt: string | null
  notes: string | null
  templateId: string | null
  programId: string | null
  membershipId: string | null
  createdBy: string | null
  /** Set when the workout is one client's part of a trainer's split session. */
  groupId: string | null
  /** Last change to the workout's exercises or sets (server time); drives auto-finish. */
  lastActivityAt: string
  /** Seconds it spent finished before being continued: not part of its duration. */
  pausedS: number
  /** Who continued it after a finish (and records it since); null = never continued. */
  resumedBy: string | null
  exercises: WorkoutExercise[]
}

export interface ExerciseRecordSummary extends ExerciseRecords {
  bestReps: number | null
  workoutsCount: number
  lastPerformedAt: string
}

export interface WorkoutSummary {
  id: string
  title: string
  startedAt: string
  finishedAt: string | null
  pausedS: number
  membershipId: string | null
  exerciseCount: number
  setCount: number
  volumeKg: number
}

// Queries -----------------------------------------------------------------------------------

export function useWorkout(id: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery(workoutQueryOptions(queryClient, id))
}

/** The live, self-syncing query of one workout (also used per client of a split session). */
export function workoutQueryOptions(queryClient: QueryClient, id: string | undefined) {
  return {
    queryKey: workoutKey(id ?? ''),
    enabled: Boolean(supabase && id),
    // While the workout is open, keep reading the server: the trainer and the client may both have
    // it open, and each must see the other's sets (and an automatic finish) before acting on them.
    staleTime: 2_000,
    refetchOnWindowFocus: true,
    refetchInterval: (query: { state: { data?: Workout } }) => (query.state.data?.finishedAt ? false : LIVE_SYNC_MS),
    retry: (failures: number, error: Error) => !(error instanceof WorkoutGoneError) && failures < 1,
    queryFn: async (): Promise<Workout> => {
      const editsBefore = localEdits.get(id!) ?? 0
      let fresh = await fetchWorkout(id!)
      // Not while sets logged offline are still on their way: they are the activity the server missed.
      const idle = Date.now() - new Date(fresh.lastActivityAt).getTime() > AUTO_FINISH_IDLE_MS
      if (!fresh.finishedAt && idle && pendingWrites(queryClient, id!) === 0) {
        // Idle too long: the server finishes it (same rule as the background job).
        const { error } = await supabase!.rpc('close_stale_workouts', { p_athlete: fresh.athleteId })
        if (!error) {
          try {
            fresh = await fetchWorkout(id!)
          } catch {
            // deleted: nothing was done in it
          }
        }
      }
      // Optimistic edits not on the server yet win over this snapshot; the next sync catches up.
      const cached = queryClient.getQueryData<Workout>(workoutKey(id!))
      if (cached && (pendingWrites(queryClient, id!) > 0 || (localEdits.get(id!) ?? 0) !== editsBefore)) return cached
      return fresh
    },
  } satisfies UseQueryOptions<Workout>
}

/** Resolves once none of these workouts has a write queued or in flight. */
export function waitForWrites(queryClient: QueryClient, workoutIds: string[]): Promise<void> {
  const idle = () => workoutIds.every((id) => pendingWrites(queryClient, id) === 0)
  if (idle()) return Promise.resolve()
  return new Promise((resolve) => {
    const unsubscribe = queryClient.getMutationCache().subscribe(() => {
      if (!idle()) return
      unsubscribe()
      resolve()
    })
  })
}

export interface ActiveWorkoutInfo {
  id: string
  title: string
  startedAt: string
  pausedS: number
  createdBy: string | null
  resumedBy: string | null
}

/** The athlete's unfinished workout, if any (resume instead of starting a second one). */
export function useActiveWorkout(athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: activeWorkoutKey(athleteId),
    enabled: Boolean(supabase && athleteId),
    queryFn: async (): Promise<ActiveWorkoutInfo | null> => {
      // Abandoned sessions (30 min without changes) are finished before "in progress" is shown,
      // unless writes from an offline stretch are still queued (they'd land in a closed workout).
      const queued = queryClient.isMutating({ mutationKey: ['workout-write'] }) > 0
      if (!queued) await supabase!.rpc('close_stale_workouts', { p_athlete: athleteId! })
      const { data, error } = await supabase!
        .from('workouts')
        .select('id, title, started_at, paused_s, created_by, resumed_by')
        .eq('athlete_id', athleteId!)
        .is('finished_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data
        ? {
            id: data.id,
            title: data.title,
            startedAt: data.started_at,
            pausedS: data.paused_s,
            createdBy: data.created_by,
            resumedBy: data.resumed_by,
          }
        : null
    },
  })
}

export function useRecentWorkouts(athleteId: string | undefined, limit = 5) {
  return useQuery({
    queryKey: [...recentWorkoutsKey(athleteId), limit],
    enabled: Boolean(supabase && athleteId),
    queryFn: async (): Promise<WorkoutSummary[]> => {
      const { data, error } = await supabase!
        .from('workout_summaries')
        .select('id, title, started_at, finished_at, paused_s, membership_id, exercise_count, set_count, volume_kg')
        .eq('athlete_id', athleteId!)
        .not('finished_at', 'is', null)
        .order('started_at', { ascending: false })
        .limit(limit)
      if (error) throw error
      return data.map((r) => ({
        id: r.id!,
        title: r.title ?? '',
        startedAt: r.started_at!,
        finishedAt: r.finished_at,
        pausedS: r.paused_s ?? 0,
        membershipId: r.membership_id,
        exerciseCount: r.exercise_count ?? 0,
        setCount: r.set_count ?? 0,
        volumeKg: Number(r.volume_kg ?? 0),
      }))
    },
  })
}

/** "Last time": completed sets from the latest other workout with this exercise. */
export function useLastPerformance(athleteId: string | undefined, exerciseId: string, excludeWorkoutId?: string) {
  return useQuery({
    queryKey: ['last-performance', athleteId, exerciseId, excludeWorkoutId],
    enabled: Boolean(supabase && athleteId),
    staleTime: 5 * 60_000,
    queryFn: () => fetchLastPerformance(athleteId!, exerciseId, excludeWorkoutId),
  })
}

export async function fetchLastPerformance(
  athleteId: string,
  exerciseId: string,
  excludeWorkoutId?: string,
): Promise<PreviousSet[]> {
  const { data, error } = await supabase!.rpc('last_performance', {
    p_athlete: athleteId,
    p_exercise: exerciseId,
    p_exclude_workout: excludeWorkoutId,
  })
  if (error) throw error
  return data.map((r) => ({
    position: r.position,
    weightKg: Number(r.weight_kg),
    reps: r.reps,
    isWarmup: r.is_warmup,
    isDrop: r.is_drop,
  }))
}

/** Records before this workout, so new sets can be flagged as PRs. */
export function useExerciseRecords(athleteId: string | undefined, excludeWorkoutId?: string) {
  return useQuery({
    queryKey: ['exercise-records', athleteId, excludeWorkoutId],
    enabled: Boolean(supabase && athleteId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('exercise_records', {
        p_athlete: athleteId!,
        p_exclude_workout: excludeWorkoutId,
      })
      if (error) throw error
      return new Map<string, ExerciseRecordSummary>(
        data.map((r) => [
          r.exercise_id,
          {
            bestWeightKg: r.best_weight_kg === null ? null : Number(r.best_weight_kg),
            bestE1rmKg: r.best_e1rm_kg === null ? null : Number(r.best_e1rm_kg),
            bestSetVolumeKg: r.best_set_volume_kg === null ? null : Number(r.best_set_volume_kg),
            bestReps: r.best_reps,
            workoutsCount: Number(r.workouts_count),
            lastPerformedAt: r.last_performed_at,
          },
        ]),
      )
    },
  })
}

// Starting ----------------------------------------------------------------------------------

export function useStartWorkout(athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { title?: string; membershipId?: string | null } = {}) => {
      const id = newId()
      const { error } = await supabase!
        .from('workouts')
        .insert({ id, athlete_id: athleteId!, title: input.title ?? '', membership_id: input.membershipId ?? null })
      if (error) throw error
      return id
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: activeWorkoutKey(athleteId) }),
  })
}

// Continuing --------------------------------------------------------------------------------

export interface ReopenedWorkout {
  workoutId: string
  athleteId: string
}

/**
 * Opens a finished workout again (a split session: every client's). Online only, like starting:
 * it isn't queued, so the screen never shows a workout as going while the server has it closed.
 */
export function useReopenWorkout(callbacks: { onSuccess?: () => void; onError?: (error: Error) => void } = {}) {
  const queryClient = useQueryClient()
  // Callbacks on the hook, not on mutate(): they still run when the finish toast's button is
  // tapped after its screen is gone.
  return useMutation({
    networkMode: 'always',
    onError: callbacks.onError,
    mutationFn: async (workoutId: string): Promise<ReopenedWorkout[]> => {
      const { data, error } = await supabase!.rpc('resume_workout', { p_workout: workoutId })
      if (error) throw error
      await Promise.all(
        data.map(async ({ workout_id: id }) => {
          // A finish from now on, by the other device or automatically, is news again.
          finishedHere.delete(id)
          try {
            const fresh = await fetchWorkout(id)
            // Replaces the finished copy; a live sync that started before can't bring it back.
            bumpLocalEdits(id)
            queryClient.setQueryData(workoutKey(id), fresh)
          } catch {
            void queryClient.invalidateQueries({ queryKey: workoutKey(id) })
          }
        }),
      )
      return data.map((r) => ({ workoutId: r.workout_id, athleteId: r.athlete_id }))
    },
    onSuccess: (reopened) => {
      for (const athleteId of new Set(reopened.map((r) => r.athleteId))) invalidateAfterFinish(queryClient, athleteId)
      for (const key of ['active-workout-groups', 'training-now', 'trainer-clients', 'memberships']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
      callbacks.onSuccess?.()
    },
  })
}

/** The exercises of the template or plan day a workout was started from, in order (none: started empty). */
export function usePlannedExercises(workoutId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['planned-exercises', workoutId],
    enabled: Boolean(supabase) && enabled,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('planned_exercises', { p_workout: workoutId })
      if (error) throw error
      return data.map((r) => r.exercise_id)
    },
  })
}

/**
 * Brings back the exercises of the workout's template or plan day that it lacks (in a split
 * session: for every client), at the end and prefilled as at the start. Queued edits go first, so
 * the server sees the workout as the screen does. `workoutId`: the workout, or any client's part.
 */
export function useRestorePlanned() {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ workoutId, workoutIds }: { workoutId: string; workoutIds: string[] }) => {
      await waitForWrites(queryClient, workoutIds)
      const { data, error } = await supabase!.rpc('restore_planned_exercises', { p_workout: workoutId })
      if (error) throw error
      await Promise.all(
        data.map(async ({ workout_id: id, added }) => {
          // Nothing added: the server already had them; this copy is behind, so catch up.
          if (added === 0) return queryClient.invalidateQueries({ queryKey: workoutKey(id) })
          try {
            const fresh = await fetchWorkout(id)
            // The added exercises are on the server only: a sync started before can't drop them.
            bumpLocalEdits(id)
            queryClient.setQueryData(workoutKey(id), fresh)
          } catch {
            void queryClient.invalidateQueries({ queryKey: workoutKey(id) })
          }
        }),
      )
      return data.reduce((sum, r) => sum + r.added, 0)
    },
  })
}

// Editing a workout -------------------------------------------------------------------------
// Every change updates the cached workout first (instant UI) and runs in one serial queue per
// workout, so a set added and immediately edited reaches the server in order.


function updateCached(queryClient: QueryClient, workoutId: string, fn: (w: Workout) => Workout) {
  bumpLocalEdits(workoutId)
  queryClient.setQueryData<Workout>(workoutKey(workoutId), (old) => (old ? fn(old) : old))
}

function mapSets(w: Workout, fn: (s: WorkoutSet) => WorkoutSet | null): Workout {
  return {
    ...w,
    exercises: w.exercises.map((e) => ({
      ...e,
      sets: e.sets.map(fn).filter((s): s is WorkoutSet => s !== null),
    })),
  }
}


export function useWorkoutActions(workoutId: string, notifyError?: () => void) {
  const queryClient = useQueryClient()
  const scope = { id: workoutScope(workoutId) }
  // On failure: tell the user and reload the workout so the screen matches the server.
  const onError = () => {
    notifyError?.()
    reloadAfterRefusal(queryClient, workoutId)
  }
  const current = () => queryClient.getQueryData<Workout>(workoutKey(workoutId))

  // The cache is updated synchronously in the wrappers below; the mutations only talk to the
  // server, queued in order behind each other. Their functions live in ./writes (by key), so a
  // write left over from an offline session still runs after a reload.
  const write = <K extends WriteKind>(kind: K) => ({ mutationKey: writeKey(kind), scope, onError })
  const insertExercise = useMutation<void, Error, WriteVariables['insertExercise']>(write('insertExercise'))
  const deleteExercise = useMutation<void, Error, WriteVariables['deleteExercise']>(write('deleteExercise'))
  const insertSet = useMutation<void, Error, WriteVariables['insertSet']>(write('insertSet'))
  const insertDrop = useMutation<void, Error, WriteVariables['insertDrop']>(write('insertDrop'))
  const patchSet = useMutation<void, Error, WriteVariables['patchSet']>(write('patchSet'))
  const patchExercise = useMutation<void, Error, WriteVariables['patchExercise']>(write('patchExercise'))
  const patchSuperset = useMutation<void, Error, WriteVariables['patchSuperset']>(write('patchSuperset'))
  const deleteSets = useMutation<void, Error, WriteVariables['deleteSets']>(write('deleteSets'))

  /**
   * `at`: a split session puts the same exercise at the same position for every client.
   * `superset`: the exercise joins (or starts) the superset with that number.
   */
  const addExercise = (exerciseId: string, planned: PlannedSet[], at?: number, superset: number | null = null) => {
    const w = current()
    const position = at ?? Math.max(-1, ...(w?.exercises.map((e) => e.position) ?? [])) + 1
    const weId = newId()
    const we: WorkoutExercise = {
      id: weId,
      exerciseId,
      position,
      notes: null,
      difficulty: null,
      athleteFeedback: null,
      superset,
      sets: planned.map((p) => ({
        id: newId(),
        workoutExerciseId: weId,
        position: p.position,
        weightKg: p.weightKg,
        reps: p.reps,
        isWarmup: false,
        isDrop: p.isDrop ?? false,
        rpe: null,
        completedAt: null,
      })),
    }
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: [...old.exercises, we].sort(byPosition),
    }))
    insertExercise.mutate({ workoutId, we })
  }

  /** New superset numbers by workout exercise id (null = plain exercise again). */
  const setSupersets = (changes: Map<string, number | null>) => {
    if (!changes.size) return
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: old.exercises.map((e) => (changes.has(e.id) ? { ...e, superset: changes.get(e.id)! } : e)),
    }))
    for (const [id, superset] of changes) patchSuperset.mutate({ workoutId, id, superset })
  }

  const removeExercise = (workoutExerciseId: string) => {
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: old.exercises.filter((e) => e.id !== workoutExerciseId),
    }))
    deleteExercise.mutate({ workoutId, workoutExerciseId })
    // The last partner of a superset gone: what's left is a plain exercise again.
    const lone = loneSupersets(current()?.exercises ?? [])
    setSupersets(new Map(lone.map((e) => [e.id, null])))
  }

  /** New set copying the previous one (not a drop of it), so the next set is one tap away. */
  const addSet = (workoutExerciseId: string) => {
    const sets = current()?.exercises.find((e) => e.id === workoutExerciseId)?.sets ?? []
    const last = sets.at(-1)
    const like = sets.findLast((s) => !s.isDrop) ?? last
    const set: WorkoutSet = {
      id: newId(),
      workoutExerciseId,
      position: (last?.position ?? 0) + 1,
      weightKg: like?.weightKg ?? 0,
      reps: like?.reps ?? 0,
      isWarmup: false,
      isDrop: false,
      rpe: null,
      completedAt: null,
    }
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: old.exercises.map((e) => (e.id === workoutExerciseId ? { ...e, sets: [...e.sets, set] } : e)),
    }))
    insertSet.mutate({ workoutId, set })
  }

  const updateSet = (setId: string, patch: SetPatch) => {
    updateCached(queryClient, workoutId, (old) => mapSets(old, (s) => (s.id === setId ? { ...s, ...patch } : s)))
    patchSet.mutate({ workoutId, setId, patch })
  }

  const setFeedback = (workoutExerciseId: string, patch: ExerciseFeedbackPatch) => {
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: old.exercises.map((e) => (e.id === workoutExerciseId ? { ...e, ...patch } : e)),
    }))
    patchExercise.mutate({ workoutId, id: workoutExerciseId, patch })
    void queryClient.invalidateQueries({ queryKey: ['plan-facts'] })
  }

  /**
   * A drop right after `afterSetId` (the last set of its chain). Reps stay empty: as many as you
   * can, typed in once done.
   */
  const addDrop = (afterSetId: string, weightKg: number) => {
    const after = current()
      ?.exercises.flatMap((e) => e.sets)
      .find((s) => s.id === afterSetId)
    if (!after || after.isWarmup) return
    const set: WorkoutSet = {
      id: newId(),
      workoutExerciseId: after.workoutExerciseId,
      position: after.position + 1,
      weightKg,
      reps: 0,
      isWarmup: false,
      isDrop: true,
      rpe: null,
      completedAt: null,
    }
    updateCached(queryClient, workoutId, (old) => ({
      ...old,
      exercises: old.exercises.map((e) => {
        if (e.id !== after.workoutExerciseId) return e
        const moved = e.sets.map((s) => (s.position > after.position ? { ...s, position: s.position + 1 } : s))
        const at = moved.findIndex((s) => s.id === afterSetId) + 1
        return { ...e, sets: [...moved.slice(0, at), set, ...moved.slice(at)] }
      }),
    }))
    insertDrop.mutate({ workoutId, set, afterSetId })
  }

  /** Removing a set that drops continue removes its drops too: they'd hang on the wrong set. */
  const removeSet = (setId: string) => {
    const sets = current()?.exercises.find((e) => e.sets.some((s) => s.id === setId))?.sets ?? []
    const index = sets.findIndex((s) => s.id === setId)
    const ids = new Set([setId, ...dropsAfter(sets, index).map((s) => s.id)])
    updateCached(queryClient, workoutId, (old) => mapSets(old, (s) => (ids.has(s.id) ? null : s)))
    deleteSets.mutate({ workoutId, setIds: [...ids] })
  }

  // Bound to this workout, so the screen keeps calling `finish.mutate({ title })`.
  const finishWrite = useMutation<FinishResult, Error, WriteVariables['finish']>(write('finish'))
  const finish = {
    mutate: (vars: { title: string }, options?: Parameters<typeof finishWrite.mutate>[1]) =>
      finishWrite.mutate({ workoutId, ...vars }, options),
    isPending: finishWrite.isPending,
  }

  const discard = useMutation({
    scope,
    retry: (failures: number, error: unknown) => retryWrite(failures, error) && failures < 3,
    onError: () => notifyError?.(),
    mutationFn: async () => {
      const athleteId = current()?.athleteId
      // Zero rows deleted = not allowed (someone else's live session, a charged one) or already gone.
      await expectRows(supabase!.from('workouts').delete().eq('id', workoutId).select('id'), 'discard workout')
      return athleteId
    },
    onSuccess: (athleteId) => {
      queryClient.removeQueries({ queryKey: workoutKey(workoutId) })
      for (const key of ['active-workout', 'recent-workouts', 'workouts-range', 'exercise-records', 'exercise-sessions', 'last-performance']) {
        void queryClient.invalidateQueries({ queryKey: [key, athleteId] })
      }
    },
  })

  return { addExercise, removeExercise, setSupersets, addSet, addDrop, updateSet, removeSet, setFeedback, finish, discard }
}
