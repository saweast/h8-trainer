import { format } from 'date-fns'

export type AnnouncementAudience = 'all' | 'trainers' | 'athletes' | 'users' | 'trainer_clients'
export const AUDIENCES: AnnouncementAudience[] = ['all', 'trainers', 'athletes', 'users', 'trainer_clients']

/** Same rule as the database check: an https:// address or a path inside the app, never "//host". */
export function isValidAnnouncementLink(url: string): boolean {
  const u = url.trim()
  if (!u) return true
  if (u.length > 300) return false
  return /^https:\/\/\S+$/.test(u) || /^\/([^/].*)?$/.test(u)
}

/** In-app paths open with the router; https links open in a new tab. */
export function isInternalLink(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//')
}

export type AnnouncementStatus = 'scheduled' | 'active' | 'ended'

export function announcementStatus(a: { startsAt: string; endsAt: string | null }, now: number): AnnouncementStatus {
  if (new Date(a.startsAt).getTime() > now) return 'scheduled'
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return 'ended'
  return 'active'
}

/** ISO → the value of an <input type="datetime-local"> in local time ("2026-12-01T09:30"). */
export function toLocalInput(iso: string | null): string {
  return iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : ''
}

/** <input type="datetime-local"> value (local time) → ISO; empty → null. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
