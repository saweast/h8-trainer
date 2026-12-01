import { parseDay } from './adminSeries'

/** The fields the admin users list sorts and filters on. */
export interface UserActivityFields {
  displayName: string
  isTrainer: boolean
  createdAt: string
  workoutsCount: number
  sessionsCount: number
  lastWorkoutAt: string | null
  /** "YYYY-MM-DD", local day of the last app open */
  lastOpenedOn: string | null
  blockedAt?: string | null
}

export type UserSort = 'name' | 'newest' | 'active' | 'workouts'
export type UserFilter = 'all' | 'trainers' | 'new' | 'inactive' | 'blocked'

/** No app open or workout for this many days = inactive. */
export const INACTIVE_DAYS = 14
/** Registered within this many days = new. */
export const NEW_DAYS = 30

const DAY_MS = 86_400_000

/** Latest of the last app open (end of that day) and the last workout or session; null = never. */
export function lastActiveMs(u: UserActivityFields): number | null {
  const opened = u.lastOpenedOn ? parseDay(u.lastOpenedOn).getTime() + DAY_MS - 1 : null
  const trained = u.lastWorkoutAt ? new Date(u.lastWorkoutAt).getTime() : null
  if (opened === null) return trained
  if (trained === null) return opened
  return Math.max(opened, trained)
}

export function matchesFilter(u: UserActivityFields, filter: UserFilter, now: number): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'trainers':
      return u.isTrainer
    case 'new':
      return now - new Date(u.createdAt).getTime() <= NEW_DAYS * DAY_MS
    case 'blocked':
      return Boolean(u.blockedAt)
    case 'inactive': {
      const last = lastActiveMs(u)
      return last === null || now - last > INACTIVE_DAYS * DAY_MS
    }
  }
}

const collator = new Intl.Collator('uk', { sensitivity: 'base' })

/** Returns a sorted copy; ties fall back to the name so the order is stable. */
export function sortUsers<T extends UserActivityFields>(users: T[], sort: UserSort): T[] {
  const byName = (a: T, b: T) => collator.compare(a.displayName, b.displayName)
  const desc = (a: number, b: number) => b - a
  const compare: Record<UserSort, (a: T, b: T) => number> = {
    name: byName,
    newest: (a, b) => desc(new Date(a.createdAt).getTime(), new Date(b.createdAt).getTime()) || byName(a, b),
    active: (a, b) => desc(lastActiveMs(a) ?? -Infinity, lastActiveMs(b) ?? -Infinity) || byName(a, b),
    workouts: (a, b) => desc(a.workoutsCount + a.sessionsCount, b.workoutsCount + b.sessionsCount) || byName(a, b),
  }
  return [...users].sort(compare[sort])
}
