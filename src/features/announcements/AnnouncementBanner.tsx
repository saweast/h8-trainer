import { useEffect, useMemo, useRef } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '@/features/auth/authContext'
import { isSupabaseConfigured } from '@/lib/supabase'
import { AnnouncementCard } from './AnnouncementCard'
import { markAnnouncementsSeen, useDismissAnnouncement, useMyAnnouncements } from './api'

const HOME_PATHS = new Set(['/', '/trainer'])

/**
 * Announcements at the top of the app: important ones on every screen (they can't be closed),
 * regular ones only on the home screens. Whatever is shown counts as seen.
 */
export function AnnouncementBanner() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const userId = isSupabaseConfigured ? user?.id : undefined
  const { data } = useMyAnnouncements(userId)
  const dismiss = useDismissAnnouncement(userId)
  const reported = useRef(new Set<string>())

  const shown = useMemo(() => (data ?? []).filter((a) => a.important || HOME_PATHS.has(pathname)), [data, pathname])

  useEffect(() => {
    const fresh = shown.filter((a) => !a.seen && !reported.current.has(a.id)).map((a) => a.id)
    if (!fresh.length) return
    fresh.forEach((id) => reported.current.add(id))
    markAnnouncementsSeen(fresh).catch(() => fresh.forEach((id) => reported.current.delete(id)))
  }, [shown])

  if (!shown.length) return null
  return (
    <div className="mb-3 flex flex-col gap-2">
      {shown.map((a) => (
        <AnnouncementCard key={a.id} announcement={a} onDismiss={() => dismiss.mutate(a.id)} />
      ))}
    </div>
  )
}
