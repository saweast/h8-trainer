/**
 * Achievements as the app shows them. The catalog (ids, thresholds, hidden flag) and the
 * progress come from the `get_achievements` RPC; names, descriptions and icons live in the app.
 */

export const ACHIEVEMENT_CATEGORIES = [
  'start',
  'workouts',
  'consistency',
  'volume',
  'records',
  'strength',
  'variety',
  'time',
  'trainer',
  'seasonal',
  'secret',
] as const
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number]

export const LEVELS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const
export type Level = (typeof LEVELS)[number]

export interface EarnedLevel {
  tier: number
  earnedAt: string
  workoutId: string | null
  seen: boolean
}

export interface Achievement {
  id: string
  category: AchievementCategory
  /** Thresholds, one per level, ascending. */
  tiers: number[]
  hidden: boolean
  /** Current progress; null for a hidden achievement not earned yet. */
  value: number | null
  earned: EarnedLevel[]
}

/** One earned level of one achievement. */
export interface Unlock {
  achievement: Achievement
  level: EarnedLevel
}

/** Colour of level `tier` (1-based). A one-level achievement is always gold. */
export function levelOf(tier: number, tierCount: number): Level {
  if (tierCount <= 1) return 'gold'
  return LEVELS[Math.min(Math.max(tier, 1), LEVELS.length) - 1]
}

/** The colour an achievement shows now: its highest earned level, or null when none. */
export function shownLevel(a: Achievement): Level | null {
  const tier = currentTier(a)
  return tier > 0 ? levelOf(tier, a.tiers.length) : null
}

/** Highest level reached (0 = none yet). */
export function currentTier(a: Achievement): number {
  return a.earned.reduce((max, e) => Math.max(max, e.tier), 0)
}

export function isComplete(a: Achievement): boolean {
  return currentTier(a) >= a.tiers.length
}

/** Next threshold and how far along the athlete is (0..1); null when complete or unknown. */
export function nextGoal(a: Achievement): { target: number; progress: number } | null {
  if (a.value === null || isComplete(a)) return null
  const target = a.tiers[currentTier(a)]
  return { target, progress: target > 0 ? Math.min(Math.max(a.value / target, 0), 1) : 0 }
}

/** The threshold to describe: the next one, or the top one once everything is earned. */
export function goalFor(a: Achievement): number {
  return a.tiers[Math.min(currentTier(a), a.tiers.length - 1)]
}

/** Achievements whose amounts read better in tonnes. */
const TONNES = new Set(['volume_total', 'volume_workout'])

/** The number shown for a threshold or a value: tonnes for volume, as is for the rest. */
export function displayAmount(id: string, amount: number): number {
  return TONNES.has(id) ? Math.round((amount / 1000) * 10) / 10 : amount
}

/** Levels earned but not celebrated yet: the highest new one per achievement, newest first. */
export function unseenUnlocks(list: Achievement[]): Unlock[] {
  return list
    .flatMap((achievement) => {
      const fresh = achievement.earned.filter((e) => !e.seen)
      if (!fresh.length) return []
      const level = fresh.reduce((top, e) => (e.tier > top.tier ? e : top))
      return [{ achievement, level }]
    })
    .sort(byNewest)
}

/** The latest earned levels (one per achievement), newest first. */
export function recentUnlocks(list: Achievement[], limit: number): Unlock[] {
  return list
    .flatMap((achievement) => {
      if (!achievement.earned.length) return []
      const level = achievement.earned.reduce((top, e) => (e.tier > top.tier ? e : top))
      return [{ achievement, level }]
    })
    .sort(byNewest)
    .slice(0, limit)
}

function byNewest(a: Unlock, b: Unlock): number {
  return b.level.earnedAt.localeCompare(a.level.earnedAt) || b.level.tier - a.level.tier
}

/**
 * Whether to list an achievement: hidden ones only once earned, the trainer ones only for
 * trainers (or anyone who already has one).
 */
export function isVisible(a: Achievement, { isTrainer }: { isTrainer: boolean }): boolean {
  if (a.hidden) return a.earned.length > 0
  if (a.id === 'mentor') return isTrainer || a.earned.length > 0
  return true
}

/** Counts for the header: earned levels out of all levels of the visible achievements. */
export function levelTotals(list: Achievement[]): { earned: number; total: number } {
  return list.reduce(
    (acc, a) => ({ earned: acc.earned + a.earned.length, total: acc.total + a.tiers.length }),
    { earned: 0, total: 0 },
  )
}

/** Seasonal windows (local dates, months 0-based like Date): when the badge can be earned. */
const SEASONS: Record<string, { month: number; from: number; to: number }> = {
  new_year: { month: 0, from: 1, to: 7 },
  independence_day: { month: 7, from: 24, to: 24 },
}

/** Whether today falls in the achievement's season (false for non-seasonal ones). */
export function isInSeason(id: string, today: Date): boolean {
  const season = SEASONS[id]
  if (!season) return false
  const day = today.getDate()
  return today.getMonth() === season.month && day >= season.from && day <= season.to
}
