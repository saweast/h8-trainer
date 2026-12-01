import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export interface Announcement {
  id: string
  title: string
  body: string
  linkUrl: string | null
  linkLabel: string | null
  important: boolean
  startsAt: string
  seen: boolean
}

const myKey = (userId: string | undefined) => ['announcements', userId] as const

/** Announcements meant for the signed-in person right now (important first). */
export function useMyAnnouncements(userId: string | undefined) {
  return useQuery({
    queryKey: myKey(userId),
    enabled: Boolean(supabase && userId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Announcement[]> => {
      const { data, error } = await supabase!.rpc('my_announcements')
      if (error) throw error
      return data.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body ?? '',
        linkUrl: a.link_url ?? null,
        linkLabel: a.link_label ?? null,
        important: a.important,
        startsAt: a.starts_at,
        seen: a.seen,
      }))
    },
  })
}

export async function markAnnouncementsSeen(ids: string[]) {
  if (!ids.length) return
  const { error } = await supabase!.rpc('mark_announcements_seen', { p_ids: ids })
  if (error) throw error
}

export function useDismissAnnouncement(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.rpc('dismiss_announcement', { p_id: id })
      if (error) throw error
    },
    onMutate: (id) => {
      queryClient.setQueryData<Announcement[]>(myKey(userId), (old) => old?.filter((a) => a.id !== id))
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: myKey(userId) }),
  })
}
