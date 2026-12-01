import { describe, expect, it } from 'vitest'
import { trainerRequestState } from './trainerRequest'

const now = new Date(2026, 11, 10, 12).getTime()
const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString()

describe('trainerRequestState', () => {
  it('has nothing to show without a request or after a cancel', () => {
    expect(trainerRequestState(null, now)).toEqual({ kind: 'none' })
    expect(trainerRequestState({ status: 'cancelled', decidedAt: daysAgo(1) }, now)).toEqual({ kind: 'none' })
  })

  it('shows pending and approved as they are', () => {
    expect(trainerRequestState({ status: 'pending', decidedAt: null }, now)).toEqual({ kind: 'pending' })
    expect(trainerRequestState({ status: 'approved', decidedAt: daysAgo(1) }, now)).toEqual({ kind: 'approved' })
  })

  it('makes a declined user wait 7 days before asking again', () => {
    const recent = trainerRequestState({ status: 'declined', decidedAt: daysAgo(2) }, now)
    expect(recent).toEqual({ kind: 'declined', retryAt: new Date(now + 5 * 86_400_000) })
    expect(trainerRequestState({ status: 'declined', decidedAt: daysAgo(8) }, now)).toEqual({ kind: 'declined', retryAt: null })
  })
})
