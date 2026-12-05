import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { Workout } from './api'
import { WorkoutSummary } from './WorkoutSummary'

const reopen = vi.fn()
let me = 'me'

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('@/features/auth/authContext', () => ({ useAuth: () => ({ user: { id: me } }) }))
vi.mock('./useReopen', () => ({ useReopen: () => ({ reopen, isPending: false }) }))
vi.mock('./WorkoutComments', () => ({ WorkoutComments: () => null }))

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

function workout(patch: Partial<Workout> = {}): Workout {
  return {
    id: 'w1',
    athleteId: 'a1',
    title: 'Груди',
    startedAt: minutesAgo(90),
    finishedAt: minutesAgo(10),
    notes: null,
    templateId: null,
    programId: null,
    membershipId: null,
    createdBy: 'me',
    groupId: null,
    lastActivityAt: minutesAgo(10),
    pausedS: 0,
    resumedBy: null,
    exercises: [],
    ...patch,
  }
}

function show(w: Workout) {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkoutSummary workout={w} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('workout summary: continuing', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
  })
  afterEach(() => {
    cleanup()
    reopen.mockClear()
    me = 'me'
  })

  it('offers to continue a workout finished a moment ago', () => {
    show(workout())
    fireEvent.click(screen.getByRole('button', { name: 'Продовжити тренування' }))
    expect(reopen).toHaveBeenCalledWith('w1')
    expect(screen.getByText(/Перерва не рахується/)).toBeInTheDocument()
  })

  it('lets the client continue the session their trainer recorded', () => {
    me = 'client'
    show(workout({ createdBy: 'trainer' }))
    expect(screen.getByRole('button', { name: 'Продовжити тренування' })).toBeInTheDocument()
  })

  it('stops offering it 3 hours after the finish', () => {
    show(workout({ startedAt: minutesAgo(300), finishedAt: minutesAgo(181) }))
    expect(screen.queryByRole('button', { name: 'Продовжити тренування' })).not.toBeInTheDocument()
  })

  it('offers a split session only to its trainer, as a whole', () => {
    show(workout({ groupId: 'g1', createdBy: 'trainer' }))
    expect(screen.queryByRole('button', { name: /Продовжити/ })).not.toBeInTheDocument()
    cleanup()
    me = 'trainer'
    show(workout({ groupId: 'g1', createdBy: 'trainer' }))
    expect(screen.getByRole('button', { name: 'Продовжити спліт' })).toBeInTheDocument()
  })

  it('shows the duration without the break', () => {
    // 80 minutes between start and finish, 30 of them a break before continuing
    show(workout({ pausedS: 30 * 60 }))
    expect(screen.getByText('50 хв')).toBeInTheDocument()
  })
})
