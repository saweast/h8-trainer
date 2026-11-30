import { describe, expect, it } from 'vitest'
import { bucketSizeFor, bucketWorkouts, periodDelta, weekStart, type ActivityDay } from './adminSeries'

function day(date: string, self: number, withTrainer = 0, usersNew = 0): ActivityDay {
  return {
    day: date,
    usersTotal: 0,
    usersNew,
    workoutsSelf: self,
    workoutsWithTrainer: withTrainer,
    trained: { d: 0, w: 0, m: 0 },
    opened: { d: null, w: null, m: null },
  }
}

describe('weekStart', () => {
  it('returns the Monday of the week', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30') // Tuesday
    expect(weekStart('2026-11-30')).toBe('2026-11-30') // Monday
    expect(weekStart('2026-12-06')).toBe('2026-11-30') // Sunday
    expect(weekStart('2027-01-01')).toBe('2026-12-28') // across the year boundary
  })
})

describe('bucketSizeFor', () => {
  it('uses days up to a month and weeks beyond', () => {
    expect(bucketSizeFor(7)).toBe('day')
    expect(bucketSizeFor(30)).toBe('day')
    expect(bucketSizeFor(90)).toBe('week')
    expect(bucketSizeFor(365)).toBe('week')
  })
})

describe('bucketWorkouts', () => {
  const days = [
    day('2026-11-28', 1), // Sat
    day('2026-11-29', 2, 1, 1), // Sun
    day('2026-11-30', 3), // Mon
    day('2026-12-01', 0, 2, 2), // Tue
  ]

  it('keeps one bucket per day', () => {
    expect(bucketWorkouts(days, 'day').map((b) => [b.start, b.self, b.withTrainer])).toEqual([
      ['2026-11-28', 1, 0],
      ['2026-11-29', 2, 1],
      ['2026-11-30', 3, 0],
      ['2026-12-01', 0, 2],
    ])
  })

  it('sums Monday-based weeks and keeps partial weeks at the edges', () => {
    expect(bucketWorkouts(days, 'week')).toEqual([
      { start: '2026-11-28', end: '2026-11-29', self: 3, withTrainer: 1, usersNew: 1 },
      { start: '2026-11-30', end: '2026-12-01', self: 3, withTrainer: 2, usersNew: 2 },
    ])
  })

  it('handles an empty series', () => {
    expect(bucketWorkouts([], 'week')).toEqual([])
  })
})

describe('periodDelta', () => {
  it('compares with the previous period', () => {
    expect(periodDelta(5, 3)).toEqual({ value: 2, direction: 'up' })
    expect(periodDelta(1, 3)).toEqual({ value: -2, direction: 'down' })
    expect(periodDelta(3, 3)).toEqual({ value: 0, direction: 'flat' })
    expect(periodDelta(3, null)).toBeNull()
  })
})
