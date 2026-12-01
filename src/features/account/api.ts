import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export interface AccountBlock {
  reason: string
  blockedAt: string
}

/** The signed-in person's block, if an admin blocked them (row-level security: own row only). */
export function useMyBlock(userId: string | undefined) {
  return useQuery({
    queryKey: ['my-block', userId],
    enabled: Boolean(supabase && userId),
    staleTime: 60_000,
    queryFn: async (): Promise<AccountBlock | null> => {
      const { data, error } = await supabase!.from('account_blocks').select('reason, blocked_at').eq('user_id', userId!).maybeSingle()
      if (error) throw error
      return data ? { reason: data.reason, blockedAt: data.blocked_at } : null
    },
  })
}

/** What deleting an account removes; the same shape for the user's own preview and the admin's. */
export interface DeletionPreview {
  workouts: number
  measurements: number
  packages: number
  templates: number
  programs: number
  plans: number
  custom_exercises: number
  offline_clients: number
  offline_client_workouts: number
  clients_with_account: number
  packages_sold: number
  exercises_copied: number
}

export function useDeletionPreview(enabled: boolean) {
  return useQuery({
    queryKey: ['deletion-preview'],
    enabled: Boolean(supabase) && enabled,
    staleTime: 0,
    queryFn: async (): Promise<DeletionPreview | null> => {
      const { data, error } = await supabase!.rpc('deletion_preview')
      if (error) throw error
      return (data as unknown as DeletionPreview | null) ?? null
    },
  })
}

/** Deletes the signed-in account and everything in it, immediately. */
export function useDeleteMyAccount() {
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase!.rpc('delete_my_account')
      if (error) throw error
    },
  })
}
