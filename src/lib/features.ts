import { isStaging } from './appEnv'

/**
 * Features that are built but hidden from clients for now: only the staging site shows them, so they
 * can be tried there first. Turning one off removes its screens, links and prompts only: the data
 * behind it keeps being collected (achievements are awarded by database triggers, leaderboards are
 * computed from finished workouts), so switching it on shows everything earned in the meantime.
 *
 * `isStaging`: test people only. `true`: clients get it with the next release.
 */
export const features = {
  achievements: isStaging,
  leaderboard: isStaging,
} as const
