/** Days a user waits after a declined request before asking again (mirrors request_trainer()). */
export const RETRY_DAYS = 7

export interface TrainerRequestLike {
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  decidedAt: string | null
}

export type TrainerRequestState =
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'declined'; retryAt: Date | null }
  | { kind: 'approved' }

/**
 * What the profile shows about becoming a trainer, from the latest request. A declined request
 * blocks a new one until `retryAt`; past that (or after a cancel) the user can ask again.
 */
export function trainerRequestState(latest: TrainerRequestLike | null, now: number): TrainerRequestState {
  if (!latest || latest.status === 'cancelled') return { kind: 'none' }
  if (latest.status === 'pending') return { kind: 'pending' }
  if (latest.status === 'approved') return { kind: 'approved' }
  const retry = latest.decidedAt ? new Date(new Date(latest.decidedAt).getTime() + RETRY_DAYS * 86_400_000) : null
  return { kind: 'declined', retryAt: retry && retry.getTime() > now ? retry : null }
}
