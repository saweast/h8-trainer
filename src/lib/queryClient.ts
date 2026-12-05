import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { dehydrate, QueryClient, type DehydrateOptions, type Mutation, type Query } from '@tanstack/react-query'
import { removeOldestQuery, type PersistedClient, type PersistQueryClientOptions } from '@tanstack/react-query-persist-client'
import { registerWorkoutWrites } from '@/features/workout/writes'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: true,
      // Kept a day, so the saved copy (below) can show the last data when the gym has no signal.
      gcTime: 24 * 60 * 60_000,
    },
    mutations: {
      retry: 2,
    },
  },
})

registerWorkoutWrites(queryClient)

// Offline copy ------------------------------------------------------------------------------
// The query cache and the workout writes not on the server yet are saved in localStorage. After a
// reload (or the phone killing the app) the last data shows at once, and the writes are sent, in
// order, once the network is back.

const STORAGE_KEY = 'h8.query-cache'
/** Bump when the shape of cached data changes, so an old copy is dropped instead of misread. */
const BUSTER = 'v1'

const isWorkoutWrite = (m: Mutation) => m.options.mutationKey?.[0] === 'workout-write'

export const dehydrateOptions: DehydrateOptions = {
  shouldDehydrateQuery: (q: Query) => q.state.status === 'success' && !String(q.queryKey[0]).startsWith('admin'),
  // Every write still waiting (paused offline, retrying on a weak signal, or in flight): one that
  // in fact reached the server is safe to send again (upserts, updates by id).
  shouldDehydrateMutation: (m) => m.state.status === 'pending' && isWorkoutWrite(m),
}

/** A write restored from storage waits for resumePausedMutations, so it must be marked paused. */
export function markPaused(client: PersistedClient): PersistedClient {
  for (const m of client.clientState.mutations) {
    if (m.state.status === 'pending') m.state = { ...m.state, isPaused: true }
  }
  return client
}

const storage = typeof window === 'undefined' ? undefined : safeLocalStorage()

function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

const persister = createSyncStoragePersister({
  storage,
  key: STORAGE_KEY,
  throttleTime: 300,
  deserialize: (raw) => markPaused(JSON.parse(raw) as PersistedClient),
  // Storage full: drop the oldest cached query and try again (writes are never dropped).
  retry: removeOldestQuery,
})

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  buster: BUSTER,
  // A copy this old is dropped as a whole; each save renews it.
  maxAge: 7 * 24 * 60 * 60_000,
  dehydrateOptions,
}

/**
 * Saves now, skipping the throttle: the phone may kill a hidden tab before the next save, and a
 * set logged right before locking the screen must survive that.
 */
export function saveOfflineCopyNow() {
  if (!storage) return
  try {
    const client: PersistedClient = {
      timestamp: Date.now(),
      buster: BUSTER,
      clientState: dehydrate(queryClient, dehydrateOptions),
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(client))
  } catch {
    // storage full or blocked: the throttled save retries with less data
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', saveOfflineCopyNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveOfflineCopyNow()
  })
}
