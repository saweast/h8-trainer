import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { Achievement } from '@/lib/achievements'
import { UnlockDrawer } from './UnlockDrawer'

const markSeen = vi.fn()
let list: Achievement[] = []

vi.mock('./api', () => ({
  useAchievements: () => ({ data: list }),
  useMarkAchievementsSeen: () => ({ mutate: markSeen }),
}))

const level = (tier: number, seen: boolean) => ({ tier, earnedAt: `2026-11-0${tier}T10:00:00Z`, workoutId: 'w', seen })

const wrap = (ui: ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('UnlockDrawer', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
  })
  afterEach(() => {
    cleanup()
    markSeen.mockClear()
  })

  it('celebrates the new levels and marks them seen when closed', () => {
    list = [
      { id: 'volume_total', category: 'volume', tiers: [1000, 6000, 150000], hidden: false, value: 7000, earned: [level(1, true), level(2, false)] },
      { id: 'weekly_streak', category: 'consistency', tiers: [4, 12], hidden: false, value: 4, earned: [level(1, false)] },
      { id: 'workouts', category: 'workouts', tiers: [10, 50], hidden: false, value: 12, earned: [level(1, true)] },
    ]
    wrap(<UnlockDrawer athleteId="a1" />)

    expect(screen.getByText('Нові досягнення!')).toBeInTheDocument()
    expect(screen.getByText('Важковаговик')).toBeInTheDocument()
    // the named level and its threshold, in tonnes
    expect(screen.getByText(/Слон · Підніми сумарно 6 т/)).toBeInTheDocument()
    expect(screen.getByText(/4 тижні поспіль/)).toBeInTheDocument()
    expect(screen.queryByText('Завсідник')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Круто!' }))
    expect(markSeen).toHaveBeenCalledTimes(1)
  })

  it('stays closed when nothing is new', () => {
    list = [{ id: 'workouts', category: 'workouts', tiers: [10, 50], hidden: false, value: 12, earned: [level(1, true)] }]
    wrap(<UnlockDrawer athleteId="a1" />)
    expect(screen.queryByText(/досягнення!/)).not.toBeInTheDocument()
  })
})
