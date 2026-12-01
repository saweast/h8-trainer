import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { browserTimeZone } from '@/lib/dates'
import type { LeaderboardFilters, LeaderboardMetric, Period } from '@/lib/leaderboard'
import { supabase } from '@/lib/supabase'

/** Rows in the top; the caller's own row comes after them when they rank lower. */
export const LEADERBOARD_LIMIT = 50

export interface LeaderboardRow {
  place: number
  name: string
  avatarUrl: string | null
  value: number
  isMe: boolean
}

export interface LeaderboardResult {
  rows: LeaderboardRow[]
  total: number
}

export interface LeaderboardQuery {
  metric: LeaderboardMetric
  exerciseId: string | null
  period: Period
  filters: LeaderboardFilters
}

/** One board: the top rows and the caller's own row (when they take part). */
export function useLeaderboard(q: LeaderboardQuery, enabled: boolean) {
  return useQuery({
    queryKey: ['leaderboard', q],
    enabled: Boolean(supabase) && enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<LeaderboardResult> => {
      const { data, error } = await supabase!.rpc('leaderboard', {
        p_metric: q.metric,
        p_exercise: q.exerciseId ?? undefined,
        p_period: q.period,
        p_sex: q.filters.sex ?? undefined,
        p_weight_class: q.filters.weightClass ?? undefined,
        p_height: q.filters.height ?? undefined,
        p_age: q.filters.age ?? undefined,
        p_scope: q.filters.scope,
        p_tz: browserTimeZone(),
        p_limit: LEADERBOARD_LIMIT,
      })
      if (error) throw error
      return {
        rows: data.map((r) => ({
          place: r.place,
          name: r.display_name,
          avatarUrl: r.avatar_url ?? null,
          value: Number(r.value),
          isMe: r.is_me,
        })),
        total: data[0]?.total ?? 0,
      }
    },
  })
}

const optInKey = (userId: string | undefined) => ['leaderboard-opt-in', userId] as const

/** Whether the signed-in person shows up in leaderboards. */
export function useLeaderboardOptIn(userId: string | undefined) {
  return useQuery({
    queryKey: optInKey(userId),
    enabled: Boolean(supabase && userId),
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase!.from('profiles').select('leaderboard_opt_in').eq('id', userId!).single()
      if (error) throw error
      return data.leaderboard_opt_in
    },
  })
}

export function useSetLeaderboardOptIn(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (value: boolean) => {
      const { error } = await supabase!.from('profiles').update({ leaderboard_opt_in: value }).eq('id', userId!)
      if (error) throw error
      return value
    },
    onMutate: (value) => {
      const previous = queryClient.getQueryData<boolean>(optInKey(userId))
      queryClient.setQueryData(optInKey(userId), value)
      return { previous }
    },
    onError: (_e, _v, ctx) => queryClient.setQueryData(optInKey(userId), ctx?.previous),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['leaderboard'] }),
  })
}
