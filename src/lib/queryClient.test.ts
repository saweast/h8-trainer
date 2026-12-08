import { dehydrate, hydrate, MutationObserver, onlineManager, QueryClient } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { retryWrite, writeKey } from '@/features/workout/writes'
import { dehydrateOptions, deserializeCopy, markPaused, serializeCopy, upgradeCachedData } from './queryClient'

afterEach(() => onlineManager.setOnline(true))

function clientWith(fn: (v: { n: number }) => Promise<void>) {
  const client = new QueryClient()
  client.setMutationDefaults(writeKey('insertSet'), { mutationFn: fn, retry: retryWrite })
  return client
}

describe('offline workout writes', () => {
  it('survive a reload and are sent in order once online', async () => {
    onlineManager.setOnline(false)
    const before = clientWith(vi.fn())
    for (const n of [1, 2, 3]) {
      void new MutationObserver<void, Error, { n: number }>(before, { mutationKey: writeKey('insertSet'), scope: { id: 'workout:w1' } })
        .mutate({ n })
        .catch(() => {})
    }
    // Some other mutation without a key is not saved: it couldn't run after a reload.
    void new MutationObserver(before, { mutationFn: async () => {} }).mutate().catch(() => {})

    const saved = JSON.stringify({ timestamp: Date.now(), buster: 'v1', clientState: dehydrate(before, dehydrateOptions) })
    const restored = markPaused(JSON.parse(saved) as PersistedClient)
    expect(restored.clientState.mutations).toHaveLength(3)

    const sent: number[] = []
    const after = clientWith(async ({ n }) => {
      sent.push(n)
    })
    hydrate(after, restored.clientState)
    onlineManager.setOnline(true)
    await after.resumePausedMutations()
    await vi.waitFor(() => expect(sent).toEqual([1, 2, 3]))
    expect(after.isMutating()).toBe(0)
  })

  it('also resume a write that was retrying on a weak signal when the app was closed', async () => {
    const before = clientWith(() => Promise.reject(new TypeError('Failed to fetch')))
    void new MutationObserver<void, Error, { n: number }>(before, { mutationKey: writeKey('insertSet'), scope: { id: 'workout:w1' } })
      .mutate({ n: 7 })
      .catch(() => {})
    await vi.waitFor(() => expect(before.getMutationCache().getAll()[0].state.failureCount).toBe(1))
    const state = dehydrate(before, dehydrateOptions)
    expect(state.mutations[0].state.isPaused).toBe(false)

    const sent: number[] = []
    const after = clientWith(async ({ n }) => {
      sent.push(n)
    })
    hydrate(after, markPaused(JSON.parse(JSON.stringify({ clientState: state })) as PersistedClient).clientState)
    await after.resumePausedMutations()
    await vi.waitFor(() => expect(sent).toEqual([7]))
    before.clear()
  })

  it('keeps retrying while there is no answer, but not after a refusal', () => {
    expect(retryWrite(50, new TypeError('Failed to fetch'))).toBe(true)
    expect(retryWrite(50, { code: '', message: 'TypeError: Failed to fetch' })).toBe(true)
    expect(retryWrite(0, { code: '42501', message: 'permission denied' })).toBe(false)
    expect(retryWrite(1, { code: 'PGRST301', message: 'JWT expired' })).toBe(true)
    expect(retryWrite(3, { code: 'PGRST301', message: 'JWT expired' })).toBe(false)
  })
})

describe('a copy saved by an older version', () => {
  it('gets the fields added since, so it reads like fresh data', () => {
    const query = (queryKey: unknown[], data: unknown) => ({ queryKey, queryHash: JSON.stringify(queryKey), state: { data } })
    const old = {
      timestamp: 0,
      buster: 'v1',
      clientState: {
        mutations: [],
        queries: [
          query(['workout', 'w1'], { id: 'w1', startedAt: 'x', createdBy: 'me', exercises: [] }),
          query(['active-workout', 'a1'], { id: 'w1', startedAt: 'x', createdBy: null }),
          query(['active-workout', 'a2'], null),
          query(['recent-workouts', 'a1', 5], [{ id: 'w0', startedAt: 'x', finishedAt: 'y' }]),
          query(['active-workout-groups'], [{ groupId: 'g1', startedAt: 'x', names: [] }]),
          query(['workout', 'w2'], { id: 'w2', startedAt: 'x', createdBy: 'me', pausedS: 600, resumedBy: 'me' }),
          query(['templates'], [{ id: 't1', startedAt: 'x' }]),
        ],
      },
    } as unknown as PersistedClient
    const data = upgradeCachedData(old).clientState.queries.map((q) => q.state.data)
    expect(data[0]).toMatchObject({ pausedS: 0, resumedBy: null })
    expect(data[1]).toMatchObject({ pausedS: 0, resumedBy: null })
    expect(data[2]).toBeNull()
    expect(data[3]).toEqual([{ id: 'w0', startedAt: 'x', finishedAt: 'y', pausedS: 0 }])
    expect(data[4]).toEqual([{ groupId: 'g1', startedAt: 'x', names: [], pausedS: 0 }])
    // Already there: kept; other data: untouched.
    expect(data[5]).toMatchObject({ pausedS: 600, resumedBy: 'me' })
    expect(data[6]).toEqual([{ id: 't1', startedAt: 'x' }])
  })
})

describe('the saved copy', () => {
  const saved = (client: QueryClient) => ({ timestamp: Date.now(), buster: 'v1', clientState: dehydrate(client, dehydrateOptions) })

  it('keeps Maps and Sets, so a reload can still call .get and .has on them', () => {
    const before = new QueryClient()
    before.setQueryData(['exercise-settings', 'a1'], new Map([['e1', { restS: 90, setupNotes: null }]]))
    before.setQueryData(['exercise-favorites', 'u1'], new Set(['e1', 'e2']))
    before.setQueryData(['plan-facts', 'p1'], new Map([['r1:1', { sets: new Map([['s1', 3]]) }]]))

    const after = new QueryClient()
    hydrate(after, deserializeCopy(serializeCopy(saved(before))).clientState)

    const settings = after.getQueryData<Map<string, { restS: number }>>(['exercise-settings', 'a1'])
    expect(settings?.get('e1')?.restS).toBe(90)
    expect(after.getQueryData<Set<string>>(['exercise-favorites', 'u1'])?.has('e2')).toBe(true)
    const facts = after.getQueryData<Map<string, { sets: Map<string, number> }>>(['plan-facts', 'p1'])
    expect(facts?.get('r1:1')?.sets.get('s1')).toBe(3)
  })

  it('saved by the version that lost Maps: cached reads are dropped, queued writes kept', () => {
    onlineManager.setOnline(false)
    const before = clientWith(vi.fn())
    before.setQueryData(['exercise-settings', 'a1'], new Map([['e1', { restS: 90 }]]))
    void new MutationObserver<void, Error, { n: number }>(before, { mutationKey: writeKey('insertSet'), scope: { id: 'workout:w1' } })
      .mutate({ n: 1 })
      .catch(() => {})

    const restored = deserializeCopy(JSON.stringify(saved(before)))
    expect(restored.clientState.queries).toEqual([])
    expect(restored.clientState.mutations).toHaveLength(1)
    expect(restored.clientState.mutations[0].state.isPaused).toBe(true)
    expect(restored).not.toHaveProperty('format')
    before.clear()
  })
})
