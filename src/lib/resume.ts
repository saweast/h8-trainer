/*
 * Continuing a finished workout (resume_workout in supabase/migrations/…_resume_workout.sql):
 * for 3 hours after the finish, by the athlete or their trainer; a split session as a whole, by
 * the trainer who ran it. The server checks the same, this only decides what to offer.
 */

/** How long after the finish a workout can still be continued. */
export const REOPEN_WINDOW_MS = 3 * 60 * 60_000

interface Reopenable {
  finishedAt: string | null
  groupId: string | null
  createdBy: string | null
}

export function canReopen(workout: Reopenable, userId: string | undefined, now: number): boolean {
  if (!workout.finishedAt || !userId) return false
  if (now - new Date(workout.finishedAt).getTime() > REOPEN_WINDOW_MS) return false
  return workout.groupId === null || workout.createdBy === userId
}

/** Who records the workout now: whoever continued it, else whoever started it. */
export function recorderOf(workout: { createdBy: string | null; resumedBy: string | null }): string | null {
  return workout.resumedBy ?? workout.createdBy
}

/** When the workout's clock starts, so the break of a continued workout isn't counted. */
export function clockStart(startedAt: string, pausedS: number): string {
  return new Date(new Date(startedAt).getTime() + (pausedS || 0) * 1000).toISOString()
}

/** Error codes of resume_workout, for the message to show. */
export function reopenErrorKind(error: unknown): 'busy' | 'tooLate' | 'forbidden' | 'other' {
  const code = (error as { code?: string } | null)?.code
  if (code === '55000') return 'busy'
  if (code === '22023') return 'tooLate'
  if (code === '42501') return 'forbidden'
  return 'other'
}

/** Exercises of the template (plan day) that some of these workouts lack, in its order, each once. */
export function missingPlanned(planned: string[], workouts: { exercises: { exerciseId: string }[] }[]): string[] {
  return [...new Set(planned)].filter((id) => workouts.some((w) => !w.exercises.some((e) => e.exerciseId === id)))
}
