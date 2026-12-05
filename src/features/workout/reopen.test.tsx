import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { finishedHere, useReopenWorkout, useWorkout } from './api'

/** One workout row behind a fake Supabase; `hold` keeps the next read waiting with what it saw. */
const fake = vi.hoisted(() => {
  const finished = {
    id: 'w1',
    athlete_id: 'a1',
    title: 'Груди',
    started_at: '2026-12-06T09:00:00.000Z',
    finished_at: '2026-12-06T10:00:00.000Z' as string | null,
    notes: null,
    template_id: null,
    program_id: null,
    membership_id: null,
    created_by: 'trainer',
    group_id: null,
    last_activity_at: new Date().toISOString(),
    paused_s: 0,
    resumed_by: null as string | null,
    workout_exercises: [],
  }
  const state = {
    finished,
    row: { ...finished },
    held: null as null | Promise<void>,
    release: () => {},
    rpcError: null as null | { code: string; message: string },
  }
  const client = {
    rpc: async (name: string) => {
      if (name !== 'resume_workout') return { data: 0, error: null }
      if (state.rpcError) return { data: null, error: state.rpcError }
      state.row = { ...state.row, finished_at: null, paused_s: 600, resumed_by: 'me', last_activity_at: new Date().toISOString() }
      return { data: [{ workout_id: 'w1', athlete_id: 'a1' }], error: null }
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            const seen = { ...state.row }
            const wait = state.held
            state.held = null
            if (wait) await wait
            return { data: seen, error: null }
          },
        }),
      }),
    }),
  }
  return { state, client }
})

vi.mock('@/lib/supabase', () => ({ supabase: fake.client, isSupabaseConfigured: true }))

/** The next read sees the row as it is now, but answers only once released. */
function holdNextRead() {
  fake.state.held = new Promise<void>((resolve) => (fake.state.release = resolve))
}

function setup(callbacks: Parameters<typeof useReopenWorkout>[0] = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => ({ workout: useWorkout('w1'), reopen: useReopenWorkout(callbacks) }), { wrapper })
}

beforeEach(() => {
  fake.state.row = { ...fake.state.finished }
  fake.state.held = null
  fake.state.rpcError = null
  finishedHere.clear()
})

describe('continuing a finished workout', () => {
  it('shows the workout as going again, with the break and who continued', async () => {
    finishedHere.add('w1')
    const { result } = setup()
    await waitFor(() => expect(result.current.workout.data?.finishedAt).toBe('2026-12-06T10:00:00.000Z'))

    await act(() => result.current.reopen.mutateAsync('w1'))
    await waitFor(() => expect(result.current.workout.data).toMatchObject({ finishedAt: null, pausedS: 600, resumedBy: 'me' }))
    // A finish from now on, by the other device or automatically, is news again.
    expect(finishedHere.has('w1')).toBe(false)
  })

  it('is not undone by a sync that read the workout before it was continued', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.workout.data?.finishedAt).not.toBeNull())

    holdNextRead()
    let stale: Promise<unknown> = Promise.resolve()
    act(() => {
      stale = result.current.workout.refetch()
    })
    await act(() => result.current.reopen.mutateAsync('w1'))
    await waitFor(() => expect(result.current.workout.data?.finishedAt).toBeNull())
    fake.state.release()
    await act(async () => {
      await stale
    })
    // The stale read (still finished) came back after the continue: it must not win.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current.workout.data?.finishedAt).toBeNull()
  })

  it("still reports back when the screen that offered it is gone (the finish toast's button)", async () => {
    const onSuccess = vi.fn()
    const onError = vi.fn()
    const { result, unmount } = setup({ onSuccess, onError })
    await waitFor(() => expect(result.current.workout.data).toBeDefined())
    const { mutate } = result.current.reopen
    unmount()

    act(() => mutate('w1'))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())

    fake.state.rpcError = { code: '55000', message: 'athlete already has a workout in progress' }
    act(() => mutate('w1'))
    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(onError.mock.calls[0][0]).toMatchObject({ code: '55000' })
  })
})
