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
/**
 * Bump when the shape of cached data changes, so an old copy is dropped instead of misread. That
 * drops the queued workout writes too; for fields that were only added, fill them in instead
 * (upgradeCachedData below).
 */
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

// Cached data whose rows are workouts (or lists of them): their fields added since v1.
const WORKOUT_DATA = new Set(['workout', 'active-workout', 'recent-workouts', 'workouts-range', 'active-workout-groups'])

/**
 * A copy saved by an older version reads like a fresh one until the refetch: workouts get the
 * fields added with continuing a finished workout (no break, never continued).
 */
export function upgradeCachedData(client: PersistedClient): PersistedClient {
  const fill = (row: unknown) => {
    if (!row || typeof row !== 'object' || !('startedAt' in row)) return
    const r = row as Record<string, unknown>
    r.pausedS ??= 0
    if ('createdBy' in r) r.resumedBy ??= null
  }
  for (const q of client.clientState.queries) {
    if (!WORKOUT_DATA.has(String(q.queryKey[0]))) continue
    const data = q.state.data
    if (Array.isArray(data)) data.forEach(fill)
    else fill(data)
  }
  return client
}

// Plain JSON turns a Map or a Set into {}, and several queries return one (exercise settings,
// records, favorites, template usage, plan facts): restored like that, `settings?.get(...)`
// threw "get is not a function". They are saved tagged and come back as they were.
const TAG = '$h8'
/** Copies saved before Maps and Sets were kept carry no format; bump if the encoding changes. */
const FORMAT = 2
type SavedCopy = PersistedClient & { format?: number }

export function serializeCopy(client: PersistedClient): string {
  return JSON.stringify({ ...client, format: FORMAT }, (_key, value: unknown) => {
    if (value instanceof Map) return { [TAG]: 'Map', entries: [...value] }
    if (value instanceof Set) return { [TAG]: 'Set', values: [...value] }
    return value
  })
}

export function deserializeCopy(raw: string): PersistedClient {
  const client = JSON.parse(raw, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || !(TAG in value)) return value
    const tagged = value as { [TAG]: unknown; entries?: [unknown, unknown][]; values?: unknown[] }
    if (tagged[TAG] === 'Map' && Array.isArray(tagged.entries)) return new Map(tagged.entries)
    if (tagged[TAG] === 'Set' && Array.isArray(tagged.values)) return new Set(tagged.values)
    return value
  }) as SavedCopy
  // An older copy has its Maps and Sets as {}: its cached reads are dropped (they refetch), the
  // queued workout writes (plain objects) are kept.
  if (client.format !== FORMAT && client.clientState) client.clientState.queries = []
  delete client.format
  return upgradeCachedData(markPaused(client))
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
  serialize: serializeCopy,
  deserialize: deserializeCopy,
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
    storage.setItem(STORAGE_KEY, serializeCopy(client))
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
