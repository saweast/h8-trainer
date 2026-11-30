/** Admin overview periods, in days (today included). */
export const ADMIN_PERIODS = [7, 30, 90, 365] as const
export type AdminPeriod = (typeof ADMIN_PERIODS)[number]

export type ActiveWindow = 'd' | 'w' | 'm'

/** One calendar day of the admin activity series (the database counts days in the admin's time zone). */
export interface ActivityDay {
  /** "2026-12-01" */
  day: string
  usersTotal: number
  usersNew: number
  workoutsSelf: number
  workoutsWithTrainer: number
  trained: Record<ActiveWindow, number>
  /** null where app-open tracking doesn't cover the whole window yet */
  opened: Record<ActiveWindow, number | null>
}

export interface WorkoutBucket {
  /** First day of the bucket, "2026-11-30" */
  start: string
  /** Last day of the bucket (same as start for daily buckets) */
  end: string
  self: number
  withTrainer: number
  usersNew: number
}

/** Short periods are shown per day; 90 days and a year per week, so bars stay readable. */
export function bucketSizeFor(period: AdminPeriod): 'day' | 'week' {
  return period <= 30 ? 'day' : 'week'
}

/** Parses "YYYY-MM-DD" as a local calendar date (no time-zone shift). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Monday of the week the day belongs to, as "YYYY-MM-DD". */
export function weekStart(day: string): string {
  const date = parseDay(day)
  const offset = (date.getDay() + 6) % 7 // Monday = 0
  date.setDate(date.getDate() - offset)
  return toDay(date)
}

function toDay(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

/**
 * Sums workouts and new users per day or per Monday-based week. Weeks cut by the period's edges
 * stay partial: start/end are the first and last day the bucket actually covers.
 */
export function bucketWorkouts(days: ActivityDay[], size: 'day' | 'week'): WorkoutBucket[] {
  const buckets: (WorkoutBucket & { key: string })[] = []
  for (const d of days) {
    const key = size === 'day' ? d.day : weekStart(d.day)
    const last = buckets.at(-1)
    if (last?.key === key) {
      last.end = d.day
      last.self += d.workoutsSelf
      last.withTrainer += d.workoutsWithTrainer
      last.usersNew += d.usersNew
    } else {
      buckets.push({
        key,
        start: d.day,
        end: d.day,
        self: d.workoutsSelf,
        withTrainer: d.workoutsWithTrainer,
        usersNew: d.usersNew,
      })
    }
  }
  return buckets.map(({ key: _key, ...bucket }) => bucket)
}

export type DeltaDirection = 'up' | 'down' | 'flat'

/** Change against the previous period; null when there's nothing to compare with. */
export function periodDelta(current: number, previous: number | null | undefined): { value: number; direction: DeltaDirection } | null {
  if (previous === null || previous === undefined) return null
  const value = current - previous
  return { value, direction: value > 0 ? 'up' : value < 0 ? 'down' : 'flat' }
}
