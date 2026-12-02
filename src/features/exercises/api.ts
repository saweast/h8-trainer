import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Equipment, MuscleGroup } from '@/data/exercises'
import { useAuth } from '@/features/auth/authContext'
import { supabase } from '@/lib/supabase'

export interface Exercise {
  id: string
  slug: string | null
  name: string
  muscle: MuscleGroup
  equipment: Equipment
  weightStepKg: number
  defaultRestS: number
  ownerId: string | null
  /** Custom exercises only: the owner's own guide. Catalog guides ship with the app. */
  description: string | null
  videoUrl: string | null
  /** The owner deleted it while it was still in use: hidden from lists and pickers, kept for history. */
  archived: boolean
}

export const exercisesKey = ['exercises'] as const

/** Global catalog + my custom exercises + those of my trainers/clients (RLS decides), archived ones included. */
const exercisesQuery = queryOptions({
  queryKey: exercisesKey,
  enabled: Boolean(supabase),
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<Exercise[]> => {
    const { data, error } = await supabase!
      .from('exercises')
      .select('id, slug, name, muscle_group, equipment, weight_step_kg, default_rest_s, owner_id, description, video_url, archived_at')
    if (error) throw error
    return data.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      muscle: r.muscle_group,
      equipment: r.equipment,
      weightStepKg: Number(r.weight_step_kg),
      defaultRestS: r.default_rest_s,
      ownerId: r.owner_id,
      description: r.description,
      videoUrl: r.video_url,
      archived: r.archived_at !== null,
    }))
  },
})

const activeOnly = (list: Exercise[]) => list.filter((e) => !e.archived)

/** Exercises to pick from: archived ones left out. */
export function useExercises() {
  return useQuery({ ...exercisesQuery, select: activeOnly })
}

/** Every exercise by id, archived ones too, so past workouts, templates and plans still resolve. */
export function useExerciseMap() {
  const query = useQuery(exercisesQuery)
  const map = new Map((query.data ?? []).map((e) => [e.id, e]))
  return { ...query, map }
}

export interface NewExercise {
  name: string
  muscle: MuscleGroup
  equipment: Equipment
  weightStepKg: number
  defaultRestS: number
  description?: string | null
  videoUrl?: string | null
}

export function useCreateExercise() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: NewExercise): Promise<Exercise> => {
      const { data, error } = await supabase!
        .from('exercises')
        .insert({
          name: input.name.trim(),
          muscle_group: input.muscle,
          equipment: input.equipment,
          weight_step_kg: input.weightStepKg,
          default_rest_s: input.defaultRestS,
          owner_id: user!.id,
          description: input.description?.trim() || null,
          video_url: input.videoUrl || null,
        })
        .select('id')
        .single()
      if (error) throw error
      return {
        ...input,
        id: data.id,
        slug: null,
        ownerId: user!.id,
        description: input.description?.trim() || null,
        videoUrl: input.videoUrl || null,
        archived: false,
      }
    },
    onSuccess: (exercise) => {
      queryClient.setQueryData<Exercise[]>(exercisesKey, (old) => (old ? [...old, exercise] : [exercise]))
    },
  })
}

export interface ExerciseGuideInput {
  id: string
  description: string | null
  /** Canonical YouTube link (youtubeWatchUrl) or null. */
  videoUrl: string | null
}

/** The owner edits the description and video of a custom exercise. */
export function useUpdateExerciseGuide() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, description, videoUrl }: ExerciseGuideInput) => {
      const { error } = await supabase!
        .from('exercises')
        .update({ description: description?.trim() || null, video_url: videoUrl || null })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: (_data, { id, description, videoUrl }) => {
      queryClient.setQueryData<Exercise[]>(exercisesKey, (old) =>
        old?.map((e) => (e.id === id ? { ...e, description: description?.trim() || null, videoUrl: videoUrl || null } : e)),
      )
    },
  })
}

/** Postgres foreign_key_violation: a workout, template or plan still uses the row. */
const FK_VIOLATION = '23503'

/**
 * The owner deletes a custom exercise. One still used by a workout, template or plan
 * (anyone's: the foreign key sees rows RLS hides) is archived instead, so history keeps its name.
 */
export function useDeleteExercise() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string): Promise<'deleted' | 'archived'> => {
      const { error } = await supabase!.from('exercises').delete().eq('id', id)
      if (!error) return 'deleted'
      if (error.code !== FK_VIOLATION) throw error
      const { error: archiveError } = await supabase!
        .from('exercises')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id)
      if (archiveError) throw archiveError
      return 'archived'
    },
    onSuccess: (result, id) => {
      queryClient.setQueryData<Exercise[]>(exercisesKey, (old) =>
        result === 'deleted' ? old?.filter((e) => e.id !== id) : old?.map((e) => (e.id === id ? { ...e, archived: true } : e)),
      )
      // a full delete cascades to setup notes
      if (result === 'deleted') void queryClient.invalidateQueries({ queryKey: ['exercise-settings'] })
    },
  })
}

export const favoritesKey = (userId: string | undefined) => ['favorite-exercises', userId] as const

/** Ids of the exercises I starred: mine, wherever I pick exercises (for myself or a client). */
export function useFavoriteExercises() {
  const { user } = useAuth()
  return useQuery({
    queryKey: favoritesKey(user?.id),
    enabled: Boolean(supabase && user),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase!.from('favorite_exercises').select('exercise_id')
      if (error) throw error
      return new Set(data.map((r) => r.exercise_id))
    },
  })
}

const toggleFavoriteKey = ['toggle-favorite'] as const

/**
 * Stars or unstars an exercise. The list reorders at once; when the last of several quick taps is
 * done, the stars are reloaded, since the instant version can be partial (tapped before the list
 * loaded) or miss a tap that failed while others went through.
 */
export function useToggleFavorite() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = favoritesKey(user?.id)
  const setStar = (exerciseId: string, favorite: boolean) =>
    queryClient.setQueryData<Set<string>>(key, (old) => {
      const next = new Set(old)
      if (favorite) next.add(exerciseId)
      else next.delete(exerciseId)
      return next
    })
  return useMutation({
    mutationKey: toggleFavoriteKey,
    mutationFn: async ({ exerciseId, favorite }: { exerciseId: string; favorite: boolean }) => {
      const { error } = favorite
        ? await supabase!.from('favorite_exercises').upsert({ user_id: user!.id, exercise_id: exerciseId }, { ignoreDuplicates: true })
        : await supabase!.from('favorite_exercises').delete().eq('user_id', user!.id).eq('exercise_id', exerciseId)
      if (error) throw error
    },
    onMutate: async ({ exerciseId, favorite }) => {
      // a load in flight would overwrite the instant star with the old list
      await queryClient.cancelQueries({ queryKey: key })
      setStar(exerciseId, favorite)
    },
    // only this exercise goes back: other taps may have been saved meanwhile
    onError: (_error, { exerciseId, favorite }) => setStar(exerciseId, !favorite),
    onSettled: () => {
      // this mutation still counts here; reloading while another tap is in flight would undo it
      if (queryClient.isMutating({ mutationKey: toggleFavoriteKey }) === 1) {
        return queryClient.invalidateQueries({ queryKey: key })
      }
    },
  })
}

export interface ExerciseSettings {
  setupNotes: string | null
  restS: number | null
  /** How much lighter a drop is, %; null = the default (src/lib/dropSets.ts). */
  dropPct: number | null
}

export const settingsKey = (athleteId: string | undefined) => ['exercise-settings', athleteId] as const

/** Per-athlete machine setup notes, preferred rest and drop size, keyed by exercise id. */
export function useExerciseSettings(athleteId: string | undefined) {
  return useQuery({
    queryKey: settingsKey(athleteId),
    enabled: Boolean(supabase && athleteId),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('athlete_exercise_settings')
        .select('exercise_id, setup_notes, rest_s, drop_pct')
        .eq('athlete_id', athleteId!)
      if (error) throw error
      return new Map<string, ExerciseSettings>(
        data.map((r) => [r.exercise_id, { setupNotes: r.setup_notes, restS: r.rest_s, dropPct: r.drop_pct }]),
      )
    },
  })
}

export function useSaveExerciseSettings(athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ exerciseId, ...settings }: ExerciseSettings & { exerciseId: string }) => {
      const { error } = await supabase!.from('athlete_exercise_settings').upsert({
        athlete_id: athleteId!,
        exercise_id: exerciseId,
        setup_notes: settings.setupNotes?.trim() || null,
        rest_s: settings.restS,
        drop_pct: settings.dropPct,
      })
      if (error) throw error
    },
    onMutate: ({ exerciseId, ...settings }) => {
      queryClient.setQueryData<Map<string, ExerciseSettings>>(settingsKey(athleteId), (old) => {
        const next = new Map(old)
        next.set(exerciseId, settings)
        return next
      })
    },
    onError: () => queryClient.invalidateQueries({ queryKey: settingsKey(athleteId) }),
  })
}

/** Sensible defaults for a new exercise, matching scripts/gen-exercise-seed.mjs. */
export function exerciseDefaults(equipment: Equipment, muscle: MuscleGroup): { weightStepKg: number; defaultRestS: number } {
  const step: Record<Equipment, number> = { machine: 5, cable: 5, barbell: 2.5, dumbbell: 2, bodyweight: 2.5, other: 2.5 }
  return {
    weightStepKg: step[equipment],
    defaultRestS: muscle === 'core' ? 60 : equipment === 'barbell' ? 120 : 90,
  }
}
