import { dehydrate, hydrate, MutationObserver, onlineManager, QueryClient } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { retryWrite, writeKey } from '@/features/workout/writes'
import { dehydrateOptions, markPaused } from './queryClient'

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
