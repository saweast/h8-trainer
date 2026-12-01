import { describe, expect, it } from 'vitest'
import { lastActiveMs, matchesFilter, sortUsers, type UserActivityFields } from './adminUsers'

const now = new Date(2026, 11, 2, 12).getTime() // 2 Dec 2026, noon local

function user(name: string, over: Partial<UserActivityFields> = {}): UserActivityFields {
  return {
    displayName: name,
    isTrainer: false,
    createdAt: new Date(2026, 0, 1).toISOString(),
    workoutsCount: 0,
    sessionsCount: 0,
    lastWorkoutAt: null,
    lastOpenedOn: null,
    ...over,
  }
}

describe('lastActiveMs', () => {
  it('takes the later of the last app open and the last workout', () => {
    const workout = new Date(2026, 10, 20, 18).toISOString()
    expect(lastActiveMs(user('a', { lastWorkoutAt: workout }))).toBe(new Date(workout).getTime())
    // An app open counts until the end of that day.
    expect(lastActiveMs(user('a', { lastWorkoutAt: workout, lastOpenedOn: '2026-11-25' }))).toBe(
      new Date(2026, 10, 26).getTime() - 1,
    )
    expect(lastActiveMs(user('a'))).toBeNull()
  })
})

describe('matchesFilter', () => {
  it('finds trainers, new and inactive users', () => {
    expect(matchesFilter(user('t', { isTrainer: true }), 'trainers', now)).toBe(true)
    expect(matchesFilter(user('u'), 'trainers', now)).toBe(false)

    expect(matchesFilter(user('n', { createdAt: new Date(2026, 10, 20).toISOString() }), 'new', now)).toBe(true)
    expect(matchesFilter(user('o'), 'new', now)).toBe(false)

    expect(matchesFilter(user('never'), 'inactive', now)).toBe(true)
    expect(matchesFilter(user('old', { lastOpenedOn: '2026-11-10' }), 'inactive', now)).toBe(true)
    expect(matchesFilter(user('recent', { lastOpenedOn: '2026-11-25' }), 'inactive', now)).toBe(false)
    expect(matchesFilter(user('x'), 'all', now)).toBe(true)
    expect(matchesFilter(user('b', { blockedAt: new Date(2026, 10, 1).toISOString() }), 'blocked', now)).toBe(true)
    expect(matchesFilter(user('ok'), 'blocked', now)).toBe(false)
  })
})

describe('sortUsers', () => {
  const anna = user('Анна', { createdAt: new Date(2026, 5, 1).toISOString(), workoutsCount: 3, lastOpenedOn: '2026-11-01' })
  const bohdan = user('Богдан', { createdAt: new Date(2026, 10, 1).toISOString(), sessionsCount: 9 })
  const viktor = user('Віктор', { workoutsCount: 3, lastWorkoutAt: new Date(2026, 11, 1).toISOString() })

  it('sorts by name, newest, last activity and workouts', () => {
    const names = (list: UserActivityFields[]) => list.map((u) => u.displayName)
    expect(names(sortUsers([viktor, bohdan, anna], 'name'))).toEqual(['Анна', 'Богдан', 'Віктор'])
    expect(names(sortUsers([anna, viktor, bohdan], 'newest'))).toEqual(['Богдан', 'Анна', 'Віктор'])
    expect(names(sortUsers([anna, bohdan, viktor], 'active'))).toEqual(['Віктор', 'Анна', 'Богдан'])
    expect(names(sortUsers([viktor, anna, bohdan], 'workouts'))).toEqual(['Богдан', 'Анна', 'Віктор'])
  })

  it('does not mutate the input', () => {
    const list = [viktor, anna]
    sortUsers(list, 'name')
    expect(list).toEqual([viktor, anna])
  })
})
