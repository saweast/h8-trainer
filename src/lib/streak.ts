import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'

/** Mirrors the limits in start_streak_pause (20261212000034_streak_pause.sql). */
export const PAUSE_MAX_DAYS = 90
export const PAUSE_BACK_DAYS = 14
export const PAUSE_AHEAD_DAYS = 60
export const PAUSE_DEFAULT_DAYS = 7

export const PAUSE_REASONS = ['injury', 'illness', 'vacation', 'other'] as const
export type PauseReason = (typeof PAUSE_REASONS)[number]

export interface StreakPause {
  id: string
  startsOn: string
  endsOn: string
  reason: PauseReason
}

export interface StreakStatus {
  /** Weeks in the current run (alive while this or last week counts). */
  current: number
  best: number
  thisWeek: boolean
  pausedNow: boolean
  /** The active pause, or the next planned one. */
  pause: StreakPause | null
  /** "Today" in the athlete's time zone, yyyy-MM-dd. */
  today: string
}

const day = (iso: string, plus: number) => format(addDays(parseISO(iso), plus), 'yyyy-MM-dd')

/** Date bounds for the pause form. */
export function pauseBounds(today: string, startsOn: string) {
  return {
    minStart: day(today, -PAUSE_BACK_DAYS),
    maxStart: day(today, PAUSE_AHEAD_DAYS),
    minEnd: startsOn,
    maxEnd: day(startsOn, PAUSE_MAX_DAYS - 1),
  }
}

/** Default pause: from today for a week. */
export function defaultPause(today: string) {
  return { startsOn: today, endsOn: day(today, PAUSE_DEFAULT_DAYS - 1) }
}

/** Why a pause can't be saved (null when it can). Same rules as the server. */
export function pauseError(startsOn: string, endsOn: string, today: string): 'range' | null {
  if (!startsOn || !endsOn) return 'range'
  const length = differenceInCalendarDays(parseISO(endsOn), parseISO(startsOn))
  const fromToday = differenceInCalendarDays(parseISO(startsOn), parseISO(today))
  if (length < 0 || length >= PAUSE_MAX_DAYS) return 'range'
  if (fromToday < -PAUSE_BACK_DAYS || fromToday > PAUSE_AHEAD_DAYS) return 'range'
  return null
}
