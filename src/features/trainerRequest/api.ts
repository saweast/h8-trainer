import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TrainerRequestLike } from '@/lib/trainerRequest'
import { supabase } from '@/lib/supabase'

export interface TrainerRequest extends TrainerRequestLike {
  id: string
  message: string | null
  declineReason: string | null
  createdAt: string
}

const myKey = (userId: string | undefined) => ['trainer-request', userId] as const

/** The signed-in user's latest request to become a trainer (row-level security: own only). */
export function useMyTrainerRequest(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: myKey(userId),
    enabled: Boolean(supabase && userId) && enabled,
    queryFn: async (): Promise<TrainerRequest | null> => {
      const { data, error } = await supabase!
        .from('trainer_requests')
        .select('id, status, message, decline_reason, created_at, decided_at')
        .eq('user_id', userId!)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return {
        id: data.id,
        status: data.status as TrainerRequest['status'],
        message: data.message,
        declineReason: data.decline_reason,
        createdAt: data.created_at,
        decidedAt: data.decided_at,
      }
    },
  })
}

export function useRequestTrainer(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (message: string) => {
      const { error } = await supabase!.rpc('request_trainer', { p_message: message })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: myKey(userId) }),
  })
}

export function useCancelTrainerRequest(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase!.rpc('cancel_trainer_request')
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: myKey(userId) }),
  })
}
