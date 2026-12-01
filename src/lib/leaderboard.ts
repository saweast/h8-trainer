/**
 * Leaderboard choices. Group keys mirror the SQL in 20261210000032_leaderboards.sql
 * (private.weight_class / height_group / age_group).
 */
import type { Sex } from './aboutMe'

/** Per-exercise metrics need an exercise; the rest are overall. */
export const STRENGTH_METRICS = ['e1rm', 'weight', 'reps', 'relative'] as const
export type StrengthMetric = (typeof STRENGTH_METRICS)[number]
export type LeaderboardMetric = StrengthMetric | 'volume' | 'workouts'

/** What the board ranks by, as the page groups it. */
export const BOARDS = ['strength', 'volume', 'workouts'] as const
export type Board = (typeof BOARDS)[number]

export const PERIODS = ['week', 'month', 'year', 'all'] as const
export type Period = (typeof PERIODS)[number]

export type Scope = 'all' | 'trainer'

export interface LeaderboardFilters {
  scope: Scope
  sex: Sex | null
  weightClass: string | null
  height: string | null
  age: string | null
}

export const NO_FILTERS: LeaderboardFilters = { scope: 'all', sex: null, weightClass: null, height: null, age: null }

const MALE_CLASSES = [59, 66, 74, 83, 93, 105, 120]
const FEMALE_CLASSES = [47, 52, 57, 63, 69, 76, 84]
const OPEN_CLASSES = [50, 60, 70, 80, 90, 100, 110]

/** IPF weight classes for a sex, or 10 kg steps without one. */
export function weightClasses(sex: Sex | null): string[] {
  if (sex === 'male') return [...MALE_CLASSES.map((b) => `m${b}`), 'm120+']
  if (sex === 'female') return [...FEMALE_CLASSES.map((b) => `f${b}`), 'f84+']
  return ['w<50', ...OPEN_CLASSES.map((b) => `w${b}`), 'w120+']
}

/** Same as private.weight_class: the class a body weight falls into. */
export function weightClass(sex: Sex | null, kg: number): string {
  if (sex === 'male') {
    const upTo = MALE_CLASSES.find((b) => kg <= b)
    return upTo ? `m${upTo}` : 'm120+'
  }
  if (sex === 'female') {
    const upTo = FEMALE_CLASSES.find((b) => kg <= b)
    return upTo ? `f${upTo}` : 'f84+'
  }
  if (kg < 50) return 'w<50'
  if (kg >= 120) return 'w120+'
  return `w${Math.floor(kg / 10) * 10}`
}

/** A class key as people read it: "−74", "120+", "70–79". */
export function weightClassLabel(key: string): string {
  const body = key.slice(1)
  if (body.endsWith('+')) return body
  if (key.startsWith('w')) {
    if (body === '<50') return '<50'
    const from = Number(body)
    return `${from}–${from + 9}`
  }
  return `−${body}`
}

export const HEIGHT_GROUPS = ['h<165', 'h165', 'h175', 'h185+'] as const
export const AGE_GROUPS = ['a<18', 'a18', 'a25', 'a35', 'a45', 'a55+'] as const

/** "<165", "165–174", "185+" / "<18", "18–24", "55+". */
export function groupLabel(key: string): string {
  const body = key.slice(1)
  if (body.startsWith('<') || body.endsWith('+')) return body
  const from = Number(body)
  const next = key.startsWith('h') ? HEIGHT_GROUPS : AGE_GROUPS
  const i = (next as readonly string[]).indexOf(key)
  const to = Number(next[i + 1].slice(1).replace('+', '')) - 1
  return `${from}–${to}`
}

/** How many filters (besides the scope) narrow the board. */
export function activeFilterCount(f: LeaderboardFilters): number {
  return [f.sex, f.weightClass, f.height, f.age].filter((v) => v !== null).length
}

/** The default period per board: strength is about the best ever, the rest about now. */
export function defaultPeriod(board: Board): Period {
  return board === 'strength' ? 'all' : 'month'
}

/** The RPC metric for a board. */
export function metricFor(board: Board, strength: StrengthMetric): LeaderboardMetric {
  return board === 'strength' ? strength : board
}

/** Boards that place people by body weight: without a weigh-in the caller isn't on them. */
export function needsBodyWeight(metric: LeaderboardMetric, filters: LeaderboardFilters): boolean {
  return metric === 'relative' || filters.weightClass !== null
}
