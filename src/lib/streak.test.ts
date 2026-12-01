import { describe, expect, it } from 'vitest'
import { defaultPause, pauseBounds, pauseError } from './streak'

describe('streak pause rules', () => {
  const today = '2026-12-01'

  it('starts a week-long pause today by default', () => {
    expect(defaultPause(today)).toEqual({ startsOn: '2026-12-01', endsOn: '2026-12-07' })
  })

  it('bounds the dates like the server', () => {
    expect(pauseBounds(today, '2026-12-01')).toEqual({
      minStart: '2026-11-17',
      maxStart: '2027-01-30',
      minEnd: '2026-12-01',
      maxEnd: '2027-02-28',
    })
  })

  it('accepts up to 90 days, from two weeks back to 60 days ahead', () => {
    expect(pauseError('2026-12-01', '2026-12-01', today)).toBeNull()
    expect(pauseError('2026-11-17', '2027-02-14', today)).toBeNull()
    expect(pauseError('2026-12-01', '2027-03-01', today)).toBe('range')
    expect(pauseError('2026-11-16', '2026-11-20', today)).toBe('range')
    expect(pauseError('2027-01-31', '2027-02-02', today)).toBe('range')
    expect(pauseError('2026-12-05', '2026-12-04', today)).toBe('range')
    expect(pauseError('', '2026-12-04', today)).toBe('range')
  })
})
