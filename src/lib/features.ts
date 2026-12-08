/**
 * Features that are built but hidden from the UI for now. Turning one off removes its screens,
 * links and prompts only: the data behind it keeps being collected (achievements are awarded by
 * database triggers, leaderboards are computed from finished workouts), so switching it back on
 * shows everything earned in the meantime.
 */
export const features = {
  achievements: false,
  leaderboard: false,
} as const
