import { dehydrate, hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { cleanup, render, screen } from '@testing-library/react'
import { Component, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { dehydrateOptions, deserializeCopy, serializeCopy } from '@/lib/queryClient'
import { ExercisesPage } from './ExercisesPage'

// The server never answers: what the page shows is the restored copy, as right after a reload.
const never = vi.hoisted(() => {
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? () => {} : chain),
    apply: () => chain,
  })
  return chain
})
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => never, rpc: () => never }, isSupabaseConfigured: true }))
vi.mock('@/features/auth/authContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))

class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: Error) {
    return { error: e.message }
  }
  render() {
    return this.state.error ? <p role="alert">{this.state.error}</p> : this.props.children
  }
}

function savedCopy(): PersistedClient {
  const before = new QueryClient()
  before.setQueryData(['exercises'], [
    { id: 'ex1', slug: null, name: 'Test press', muscle: 'chest', equipment: 'barbell', weightStepKg: 2.5, defaultRestS: 90, ownerId: 'me', description: null, videoUrl: null, archived: false },
  ])
  before.setQueryData(['favorite-exercises', 'me'], new Set(['ex1']))
  before.setQueryData(['my-athlete', 'me'], 'a1')
  return { timestamp: Date.now(), buster: 'v1', clientState: dehydrate(before, dehydrateOptions) }
}

function renderRestored(restored: PersistedClient) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  hydrate(client, restored.clientState)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Boundary>
          <ExercisesPage />
        </Boundary>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(cleanup)

describe('exercises page after a reload', () => {
  it('BEFORE the fix: a copy saved with plain JSON crashes the page', () => {
    renderRestored(JSON.parse(JSON.stringify(savedCopy())) as PersistedClient)
    expect(screen.getByRole('alert')).toHaveTextContent('is not a function')
  })

  it('AFTER the fix: the restored favorites render, star on', () => {
    renderRestored(deserializeCopy(serializeCopy(savedCopy())))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Test press')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Test press/, pressed: true })).toBeInTheDocument()
  })

  it('AFTER the fix: a broken copy already in a phone does not crash either', () => {
    renderRestored(deserializeCopy(JSON.stringify(savedCopy())))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
