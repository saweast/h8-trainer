import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Achievement, AchievementCategory, EarnedLevel } from '@/lib/achievements'
import type { PauseReason, StreakStatus } from '@/lib/streak'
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

const streakKey = (athleteId: string | undefined) => ['streak', athleteId] as const

interface StreakRow {
  current: number
  best: number
  this_week: boolean
  paused_now: boolean
  pause: { id: string; starts_on: string; ends_on: string; reason: PauseReason } | null
  today: string
}

/** Current and best weekly streak, this week's state and the active or next pause. */
export function useStreakStatus(athleteId: string | undefined) {
  return useQuery({
    queryKey: streakKey(athleteId),
    enabled: Boolean(supabase && athleteId),
    staleTime: 60_000,
    queryFn: async (): Promise<StreakStatus> => {
      const { data, error } = await supabase!.rpc('streak_status', { p_athlete: athleteId! })
      if (error) throw error
      const r = data as unknown as StreakRow
      return {
        current: r.current,
        best: r.best,
        thisWeek: r.this_week,
        pausedNow: r.paused_now,
        pause: r.pause ? { id: r.pause.id, startsOn: r.pause.starts_on, endsOn: r.pause.ends_on, reason: r.pause.reason } : null,
        today: r.today,
      }
    },
  })
}

function useRefreshStreak(athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: streakKey(athleteId) })
    // a pause dated back can join two runs into a longer streak
    void queryClient.invalidateQueries({ queryKey: achievementsKey(athleteId) })
  }
}

export function useStartPause(athleteId: string | undefined) {
  const refresh = useRefreshStreak(athleteId)
  return useMutation({
    mutationFn: async (p: { startsOn: string; endsOn: string; reason: PauseReason }) => {
      const { error } = await supabase!.rpc('start_streak_pause', {
        p_athlete: athleteId!,
        p_starts_on: p.startsOn,
        p_ends_on: p.endsOn,
        p_reason: p.reason,
      })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useEndPause(athleteId: string | undefined) {
  const refresh = useRefreshStreak(athleteId)
  return useMutation({
    mutationFn: async (pauseId: string) => {
      const { error } = await supabase!.rpc('end_streak_pause', { p_id: pauseId })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}
