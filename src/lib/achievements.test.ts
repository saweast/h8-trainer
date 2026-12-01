import { describe, expect, it } from 'vitest'
import {
  currentTier,
  displayAmount,
  goalFor,
  isInSeason,
  isVisible,
  levelOf,
  levelTotals,
  nextGoal,
  recentUnlocks,
  unseenUnlocks,
  type Achievement,
} from './achievements'

const level = (tier: number, earnedAt: string, seen = true) => ({ tier, earnedAt, workoutId: null, seen })

function achievement(partial: Partial<Achievement> & { id: string }): Achievement {
  return { category: 'workouts', tiers: [10, 50, 100], hidden: false, value: 0, earned: [], ...partial }
}

describe('levels', () => {
  it('colours levels from bronze up, and one-level achievements gold', () => {
    expect(levelOf(1, 3)).toBe('bronze')
    expect(levelOf(3, 3)).toBe('gold')
    expect(levelOf(5, 5)).toBe('diamond')
    expect(levelOf(1, 1)).toBe('gold')
  })

  it('tracks the next goal and stops when everything is earned', () => {
    const a = achievement({ id: 'workouts', value: 30, earned: [level(1, '2026-10-01')] })
    expect(currentTier(a)).toBe(1)
    expect(nextGoal(a)).toEqual({ target: 50, progress: 0.6 })
    expect(goalFor(a)).toBe(50)

    const done = achievement({ id: 'workouts', value: 120, earned: [1, 2, 3].map((t) => level(t, '2026-10-01')) })
    expect(nextGoal(done)).toBeNull()
    expect(goalFor(done)).toBe(100)
  })

  it('shows no progress for a hidden achievement', () => {
    expect(nextGoal(achievement({ id: 'midnight', hidden: true, value: null, tiers: [1] }))).toBeNull()
  })

  it('shows volume in tonnes', () => {
    expect(displayAmount('volume_total', 150_000)).toBe(150)
    expect(displayAmount('volume_workout', 5_250)).toBe(5.3)
    expect(displayAmount('plates_bench', 100)).toBe(100)
  })
})

describe('unlocks', () => {
  const list = [
    achievement({ id: 'workouts', earned: [level(1, '2026-10-01', true), level(2, '2026-11-01', false)] }),
    achievement({ id: 'first_pr', tiers: [1], earned: [level(1, '2026-11-02', false)] }),
    achievement({ id: 'explorer', earned: [level(1, '2026-09-01')] }),
    achievement({ id: 'prs' }),
  ]

  it('celebrates only the highest new level per achievement, newest first', () => {
    expect(unseenUnlocks(list).map((u) => [u.achievement.id, u.level.tier])).toEqual([
      ['first_pr', 1],
      ['workouts', 2],
    ])
  })

  it('lists the latest earned levels', () => {
    expect(recentUnlocks(list, 2).map((u) => u.achievement.id)).toEqual(['first_pr', 'workouts'])
  })

  it('counts earned levels out of all', () => {
    expect(levelTotals(list)).toEqual({ earned: 4, total: 10 })
  })

  it('lists secrets once earned and the mentor badge for trainers', () => {
    expect(isVisible(achievement({ id: 'midnight', hidden: true }), { isTrainer: false })).toBe(false)
    expect(isVisible(achievement({ id: 'midnight', hidden: true, earned: [level(1, '2026-11-01')] }), { isTrainer: false })).toBe(true)
    expect(isVisible(achievement({ id: 'mentor' }), { isTrainer: false })).toBe(false)
    expect(isVisible(achievement({ id: 'mentor' }), { isTrainer: true })).toBe(true)
  })
})

describe('seasons', () => {
  it('knows when a seasonal badge can be earned', () => {
    expect(isInSeason('new_year', new Date(2027, 0, 1))).toBe(true)
    expect(isInSeason('new_year', new Date(2027, 0, 7, 23, 59))).toBe(true)
    expect(isInSeason('new_year', new Date(2027, 0, 8))).toBe(false)
    expect(isInSeason('independence_day', new Date(2026, 7, 24))).toBe(true)
    expect(isInSeason('independence_day', new Date(2026, 7, 25))).toBe(false)
    expect(isInSeason('workouts', new Date(2027, 0, 1))).toBe(false)
  })
})
