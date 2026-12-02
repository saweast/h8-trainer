import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFavoriteExercises, useToggleFavorite } from './api'

/** A tiny stand-in for the favorite_exercises table; `hold` keeps the next call of a kind waiting. */
const fake = vi.hoisted(() => {
  const state = {
    rows: new Set<string>(),
    // null: hold the next call of this kind; a function: that call is waiting for it
    held: new Map<string, (() => void) | null>(),
    failing: new Set<string>(),
  }
  const gate = (kind: string) =>
    state.held.get(kind) === null ? new Promise<void>((resolve) => state.held.set(kind, resolve)) : Promise.resolve()
  const write = async (kind: string, exerciseId: string, apply: () => void) => {
    await gate(kind)
    if (state.failing.has(exerciseId)) return { error: new Error('offline') }
    apply()
    return { error: null }
  }
  const client = {
    from: () => ({
      select: async () => {
        await gate('select')
        return { data: [...state.rows].map((exercise_id) => ({ exercise_id })), error: null }
      },
      upsert: ({ exercise_id }: { exercise_id: string }) =>
        write(`upsert:${exercise_id}`, exercise_id, () => state.rows.add(exercise_id)),
      delete: () => ({
        eq: () => ({
          eq: (_column: string, exerciseId: string) =>
            write(`delete:${exerciseId}`, exerciseId, () => state.rows.delete(exerciseId)),
        }),
      }),
    }),
  }
  return { state, client }
})

vi.mock('@/lib/supabase', () => ({ supabase: fake.client, isSupabaseConfigured: true }))
vi.mock('@/features/auth/authContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))

/** Holds the next call of `kind`; returns a function that lets it go. */
function hold(kind: string) {
  fake.state.held.set(kind, null)
  return () => {
    const release = fake.state.held.get(kind)
    fake.state.held.delete(kind)
    release?.()
  }
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => ({ favorites: useFavoriteExercises(), toggle: useToggleFavorite() }), { wrapper })
}

const starred = (result: ReturnType<typeof setup>['result']) => [...(result.current.favorites.data ?? [])].sort()

beforeEach(() => {
  fake.state.rows = new Set(['bench', 'squat'])
  fake.state.held.clear()
  fake.state.failing.clear()
})

describe('favorite exercises', () => {
  it('keeps the other stars when one is tapped before the list has loaded', async () => {
    const releaseFirstLoad = hold('select')
    const { result } = setup()

    await act(() => result.current.toggle.mutateAsync({ exerciseId: 'row', favorite: true }))
    releaseFirstLoad()

    await waitFor(() => expect(starred(result)).toEqual(['bench', 'row', 'squat']))
  })

  it('takes back only the star that failed, keeping a quicker tap that was saved', async () => {
    const { result } = setup()
    await waitFor(() => expect(starred(result)).toEqual(['bench', 'squat']))

    fake.state.failing.add('row')
    const releaseRow = hold('upsert:row')
    let failed: Promise<unknown> = Promise.resolve()
    act(() => {
      failed = result.current.toggle.mutateAsync({ exerciseId: 'row', favorite: true }).catch(() => 'failed')
    })
    await waitFor(() => expect(starred(result)).toContain('row'))

    await act(() => result.current.toggle.mutateAsync({ exerciseId: 'squat', favorite: false }))
    await waitFor(() => expect(starred(result)).toEqual(['bench', 'row']))

    releaseRow()
    await act(async () => {
      expect(await failed).toBe('failed')
    })
    await waitFor(() => expect(starred(result)).toEqual(['bench']))
  })
})
