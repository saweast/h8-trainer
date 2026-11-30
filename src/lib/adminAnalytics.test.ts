import { describe, expect, it } from 'vitest'
import { averageRetention, churnedUsers, cohortRows, setsByMuscle, workoutFunnel } from './adminAnalytics'
import type { UserActivityFields } from './adminUsers'

describe('cohortRows', () => {
  const cells = [
    { cohort: '2026-11-16', cohortSize: 4, weekIndex: 0, active: 4 },
    { cohort: '2026-11-16', cohortSize: 4, weekIndex: 1, active: 2 },
    { cohort: '2026-11-16', cohortSize: 4, weekIndex: 2, active: 1 },
    { cohort: '2026-11-30', cohortSize: 2, weekIndex: 0, active: 1 },
  ]

  it('builds rows newest first with shares and padding for weeks not reached', () => {
    expect(cohortRows(cells, 3)).toEqual([
      { cohort: '2026-11-30', size: 2, weeks: [0.5, null, null], counts: [1, null, null] },
      { cohort: '2026-11-16', size: 4, weeks: [1, 0.5, 0.25], counts: [4, 2, 1] },
    ])
  })

  it('averages each week over the cohorts that reached it, weighted by size', () => {
    const rows = cohortRows(cells, 3)
    // week 0: (4 + 1) / (4 + 2); week 1: 2 / 4; week 2: 1 / 4
    expect(averageRetention(rows, 3)).toEqual([5 / 6, 0.5, 0.25])
    expect(averageRetention([], 2)).toEqual([null, null])
  })

  it('treats an empty cohort as 0%', () => {
    expect(cohortRows([{ cohort: '2026-11-30', cohortSize: 0, weekIndex: 0, active: 0 }], 1)[0].weeks).toEqual([0])
  })
})

describe('workoutFunnel', () => {
  it('counts users reaching each workout milestone', () => {
    const users = [0, 0, 1, 2, 3, 5, 12].map((workoutsCount) => ({ workoutsCount }))
    expect(workoutFunnel(users).map((s) => [s.min, s.count])).toEqual([
      [0, 7],
      [1, 5],
      [2, 4],
      [5, 2],
      [10, 1],
    ])
    expect(workoutFunnel(users)[1].share).toBeCloseTo(5 / 7)
    expect(workoutFunnel([])[0]).toEqual({ min: 0, count: 0, share: 0 })
  })
})

describe('churnedUsers', () => {
  const now = new Date(2026, 11, 2, 12).getTime()
  const user = (name: string, workoutsCount: number, lastWorkoutDaysAgo: number | null): UserActivityFields => ({
    displayName: name,
    isTrainer: false,
    createdAt: new Date(2026, 0, 1).toISOString(),
    workoutsCount,
    sessionsCount: 0,
    lastWorkoutAt: lastWorkoutDaysAgo === null ? null : new Date(now - lastWorkoutDaysAgo * 86_400_000).toISOString(),
    lastOpenedOn: null,
  })

  it('finds regulars quiet for 14+ days, most recently gone first', () => {
    const list = churnedUsers(
      [user('regular-gone', 8, 40), user('regular-recent', 8, 3), user('few', 2, 40), user('gone-lately', 3, 20), user('never', 0, null)],
      now,
    )
    expect(list.map((u) => u.displayName)).toEqual(['gone-lately', 'regular-gone'])
  })
})

describe('setsByMuscle', () => {
  it('sums sets per muscle group, largest first, skipping empty groups', () => {
    expect(
      setsByMuscle([
        { muscleGroup: 'back', sets: 10 },
        { muscleGroup: 'chest', sets: 12 },
        { muscleGroup: 'back', sets: 6 },
        { muscleGroup: 'calves', sets: 0 },
      ]),
    ).toEqual([
      { muscleGroup: 'back', sets: 16 },
      { muscleGroup: 'chest', sets: 12 },
    ])
  })
})
