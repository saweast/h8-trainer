import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Achievement, AchievementCategory, EarnedLevel } from '@/lib/achievements'
import { supabase } from '@/lib/supabase'

export const achievementsKey = (athleteId: string | undefined) => ['achievements', athleteId] as const

interface EarnedRow {
  tier: number
  earned_at: string
  workout_id: string | null
  seen: boolean
}

/** The whole catalog with the athlete's progress and earned levels (self or a linked trainer). */
export function useAchievements(athleteId: string | undefined) {
  return useQuery({
    queryKey: achievementsKey(athleteId),
    enabled: Boolean(supabase && athleteId),
    staleTime: 60_000,
    queryFn: async (): Promise<Achievement[]> => {
      const { data, error } = await supabase!.rpc('get_achievements', { p_athlete: athleteId! })
      if (error) throw error
      return data.map((a) => ({
        id: a.id,
        category: a.category as AchievementCategory,
        tiers: a.tiers.map(Number),
        hidden: a.hidden,
        value: a.value === null ? null : Number(a.value),
        earned: ((a.earned ?? []) as unknown as EarnedRow[]).map(
          (e): EarnedLevel => ({ tier: e.tier, earnedAt: e.earned_at, workoutId: e.workout_id, seen: e.seen }),
        ),
      }))
    },
  })
}

/** The person has seen their new levels (no-op on someone else's athlete). */
export function useMarkAchievementsSeen(athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase!.rpc('mark_achievements_seen', { p_athlete: athleteId! })
      if (error) throw error
    },
    onMutate: () => {
      queryClient.setQueryData<Achievement[]>(achievementsKey(athleteId), (old) =>
        old?.map((a) => ({ ...a, earned: a.earned.map((e) => ({ ...e, seen: true })) })),
      )
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: achievementsKey(athleteId) }),
  })
}
