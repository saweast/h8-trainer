import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { Workout, WorkoutSet } from './api'
import { WorkoutSummary } from './WorkoutSummary'
import { workoutKey, writeKey, type WriteKind } from './writes'

const reopen = vi.fn()
let me = 'me'
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('@/features/auth/authContext', () => ({ useAuth: () => ({ user: { id: me } }) }))
vi.mock('./useReopen', () => ({ useReopen: () => ({ reopen, isPending: false }) }))
vi.mock('./WorkoutComments', () => ({ WorkoutComments: () => null }))
vi.mock('sonner', () => ({ toast }))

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

/** The summary of the cached workout, so edits show up as they do on the real screen. */
function showCached(w: Workout) {
  const client = new QueryClient()
  const writes: { kind: WriteKind; vars: unknown }[] = []
  for (const kind of ['patchSet', 'deleteSets', 'deleteExercise'] as const) {
    client.setMutationDefaults(writeKey(kind), {
      mutationFn: async (vars: unknown) => {
        writes.push({ kind, vars })
      },
    })
  }
  client.setQueryData(workoutKey(w.id), w)
  function Cached() {
    const { data } = useQuery<Workout>({ queryKey: workoutKey(w.id), enabled: false })
    return data ? <WorkoutSummary workout={data} /> : null
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Cached />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, writes }
}

const done = (id: string, weightKg: number, reps: number, flags: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id,
  workoutExerciseId: id.startsWith('b') ? 'we2' : 'we1',
  position: Number(id.slice(1)),
  weightKg,
  reps,
  isWarmup: false,
  isDrop: false,
  rpe: null,
  completedAt: minutesAgo(20),
  ...flags,
})

const twoExercises = () =>
  workout({
    exercises: [
      {
        id: 'we1',
        exerciseId: 'bench',
        position: 0,
        notes: null,
        difficulty: null,
        athleteFeedback: null,
        superset: null,
        sets: [done('a1', 80, 8), done('a2', 80, 6), done('a3', 60, 10, { isDrop: true })],
      },
      {
        id: 'we2',
        exerciseId: 'pullup',
        position: 1,
        notes: null,
        difficulty: null,
        athleteFeedback: null,
        superset: null,
        sets: [done('b1', 0, 10)],
      },
    ],
  })

function startFixing() {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Дії з тренуванням' }), { key: 'Enter' })
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Виправити підходи' }))
}

describe('workout summary: fixing sets', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  })
  afterEach(cleanup)

  it('fixes a weight in place: the set stays done and the workout finished', async () => {
    const { writes } = showCached(twoExercises())
    expect(screen.queryByRole('textbox', { name: 'кг' })).not.toBeInTheDocument()
    startFixing()

    // No done toggles, no new sets: only the values and the set menu.
    expect(screen.queryByRole('button', { name: /Сет виконано|Скасувати виконання/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Сет$/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'кг' })).toHaveLength(4)
    const kg = screen.getAllByRole('textbox', { name: 'кг' }) as HTMLInputElement[]
    kg[1].focus() // typing, then straight to "Done": leaving the field saves it
    fireEvent.change(kg[1], { target: { value: '82,5' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Готово' })[0])

    await waitFor(() => expect(writes).toEqual([{ kind: 'patchSet', vars: { workoutId: 'w1', setId: 'a2', patch: { weightKg: 82.5 } } }]))
    expect(screen.queryByRole('textbox', { name: 'кг' })).not.toBeInTheDocument()
  })

  it('keeps the reps of a done set when the field is emptied', () => {
    const { writes } = showCached(twoExercises())
    startFixing()
    const reps = screen.getAllByRole('textbox', { name: 'Повт' }) as HTMLInputElement[]
    fireEvent.change(reps[0], { target: { value: '' } })
    fireEvent.blur(reps[0])
    expect(reps[0].value).toBe('8')
    expect(writes).toEqual([])
  })

  it('deletes a set with its drop, the last set of an exercise with the exercise, but not the very last set', async () => {
    const { client, writes } = showCached(twoExercises())
    startFixing()
    const menu = (row: number) => {
      fireEvent.keyDown(screen.getAllByRole('button', { name: 'Дії із сетом' })[row], { key: 'Enter' })
      return within(screen.getByRole('menu'))
    }

    fireEvent.click(menu(1).getByRole('menuitem', { name: /Видалити сет/ }))
    await waitFor(() => expect(writes.at(-1)).toEqual({ kind: 'deleteSets', vars: { workoutId: 'w1', setIds: ['a2', 'a3'] } }))

    fireEvent.click(menu(1).getByRole('menuitem', { name: /Видалити сет/ })) // pull-ups: their only set
    await waitFor(() => expect(writes.at(-1)).toEqual({ kind: 'deleteExercise', vars: { workoutId: 'w1', workoutExerciseId: 'we2' } }))

    fireEvent.click(menu(0).getByRole('menuitem', { name: /Видалити сет/ }))
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Це останній підхід/))
    expect(client.getQueryData<Workout>(workoutKey('w1'))?.exercises.flatMap((e) => e.sets.map((x) => x.id))).toEqual(['a1'])
  })
})

describe('workout summary: fixing sets, the details', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  })
  afterEach(cleanup)

  it('takes an emptied weight back instead of saving 0 kg', async () => {
    const { writes } = showCached(twoExercises())
    startFixing()
    const kg = screen.getAllByRole('textbox', { name: 'кг' }) as HTMLInputElement[]
    fireEvent.change(kg[0], { target: { value: '' } })
    // Not even after the pause that saves while typing.
    await new Promise((r) => setTimeout(r, 1300))
    fireEvent.blur(kg[0])
    expect(kg[0].value).toBe('80')
    expect(writes).toEqual([])
    // 0 kg on purpose is typed as 0.
    fireEvent.change(kg[0], { target: { value: '0' } })
    fireEvent.blur(kg[0])
    await waitFor(() => expect(writes).toEqual([{ kind: 'patchSet', vars: { workoutId: 'w1', setId: 'a1', patch: { weightKg: 0 } } }]))
  })

  it('saves what was typed when the screen goes away without leaving the field', async () => {
    const { writes } = showCached(twoExercises())
    startFixing()
    const reps = screen.getAllByRole('textbox', { name: 'Повт' }) as HTMLInputElement[]
    fireEvent.change(reps[1], { target: { value: '7' } })
    cleanup() // the back gesture: no blur, the debounce timer gone
    await waitFor(() => expect(writes).toEqual([{ kind: 'patchSet', vars: { workoutId: 'w1', setId: 'a2', patch: { reps: 7 } } }]))
  })

  it("refreshes the trainer's client list and the leaderboards once done", async () => {
    const { client } = showCached(twoExercises())
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    startFixing()
    fireEvent.click(screen.getAllByRole('button', { name: 'Готово' })[0])
    await waitFor(() => {
      const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0])
      expect(keys).toEqual(expect.arrayContaining(['recent-workouts', 'trainer-clients', 'leaderboard']))
    })
  })
})
