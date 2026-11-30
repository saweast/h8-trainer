import { lastActiveMs, type UserActivityFields } from './adminUsers'

// Retention ----------------------------------------------------------------------------------

export interface CohortCell {
  /** Monday of the registration week, "YYYY-MM-DD" */
  cohort: string
  cohortSize: number
  weekIndex: number
  active: number
}

export interface CohortRow {
  cohort: string
  size: number
  /** Share active in week 0, 1, 2…; null = that week hasn't started yet */
  weeks: (number | null)[]
  /** Active counts behind `weeks` */
  counts: (number | null)[]
}

/** Shapes the cohort cells into rows, newest cohort first, each padded to `weeks` columns. */
export function cohortRows(cells: CohortCell[], weeks: number): CohortRow[] {
  const byCohort = new Map<string, CohortRow>()
  for (const c of cells) {
    let row = byCohort.get(c.cohort)
    if (!row) {
      row = { cohort: c.cohort, size: c.cohortSize, weeks: Array(weeks).fill(null), counts: Array(weeks).fill(null) }
      byCohort.set(c.cohort, row)
    }
    if (c.weekIndex < weeks) {
      row.counts[c.weekIndex] = c.active
      row.weeks[c.weekIndex] = c.cohortSize ? c.active / c.cohortSize : 0
    }
  }
  return [...byCohort.values()].sort((a, b) => (a.cohort < b.cohort ? 1 : -1))
}

/** Size-weighted share active in each week since registration, over the cohorts that reached it. */
export function averageRetention(rows: CohortRow[], weeks: number): (number | null)[] {
  return Array.from({ length: weeks }, (_, i) => {
    let active = 0
    let size = 0
    for (const r of rows) {
      const count = r.counts[i]
      if (count === null || count === undefined) continue
      active += count
      size += r.size
    }
    return size ? active / size : null
  })
}

export interface FunnelStep {
  /** Minimum own finished workouts; 0 = registered */
  min: number
  count: number
  /** Share of everyone registered */
  share: number
}

export const FUNNEL_STEPS = [0, 1, 2, 5, 10] as const

/** Registered → 1st → 2nd → 5th → 10th own workout. */
export function workoutFunnel(users: Pick<UserActivityFields, 'workoutsCount'>[]): FunnelStep[] {
  const total = users.length
  return FUNNEL_STEPS.map((min) => {
    const count = users.filter((u) => u.workoutsCount >= min).length
    return { min, count, share: total ? count / total : 0 }
  })
}

/** Regulars who stopped: at least `minWorkouts` own workouts, nothing for `days` days. Most recently gone first. */
export function churnedUsers<T extends UserActivityFields>(users: T[], now: number, days = 14, minWorkouts = 3): T[] {
  const cutoff = now - days * 86_400_000
  return users
    .filter((u) => {
      const last = lastActiveMs(u)
      return u.workoutsCount >= minWorkouts && last !== null && last < cutoff
    })
    .sort((a, b) => (lastActiveMs(b) ?? 0) - (lastActiveMs(a) ?? 0))
}

// Exercises ------------------------------------------------------------------------------------

export interface ExerciseUse {
  muscleGroup: string
  sets: number
}

/** Working sets per muscle group, largest first; groups with no sets are left out. */
export function setsByMuscle(stats: ExerciseUse[]): { muscleGroup: string; sets: number }[] {
  const totals = new Map<string, number>()
  for (const s of stats) totals.set(s.muscleGroup, (totals.get(s.muscleGroup) ?? 0) + s.sets)
  return [...totals.entries()]
    .filter(([, sets]) => sets > 0)
    .map(([muscleGroup, sets]) => ({ muscleGroup, sets }))
    .sort((a, b) => b.sets - a.sets || a.muscleGroup.localeCompare(b.muscleGroup))
}
