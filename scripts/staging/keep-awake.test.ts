// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAST } from '../demo/seed.mjs'
import { keepAwake, PERSON, TABLES } from './keep-awake.mjs'

const env = { url: 'https://staging.test', anonKey: 'sb_publishable_x', password: 'test-password-1' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** Answers like Supabase; `answers` replaces single paths. */
function stubSupabase(answers: Record<string, () => Response> = {}) {
  const fetch = vi.fn((input: string, _init?: RequestInit) => {
    const path = new URL(input).pathname
    if (answers[path]) return Promise.resolve(answers[path]())
    if (path === '/auth/v1/token') return Promise.resolve(json({ access_token: 'token-1' }))
    if (path === '/auth/v1/logout') return Promise.resolve(new Response(null, { status: 204 }))
    return Promise.resolve(json([{ id: 1 }, { id: 2 }]))
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

describe('staging keep awake', () => {
  it('signs in as a seeded person, reads every table and signs out', async () => {
    const fetch = stubSupabase()
    expect(await keepAwake(env)).toEqual(TABLES.map((t) => `${t}: 2`))
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/auth/v1/token',
      ...TABLES.map((t) => `/rest/v1/${t}`),
      '/auth/v1/logout',
    ])
    expect(Object.values(CAST).map((p) => p.email)).toContain(PERSON)
  })

  it('never writes to a table', async () => {
    const fetch = stubSupabase()
    await keepAwake(env)
    const writes = fetch.mock.calls.filter(([url, init]) => url.includes('/rest/') && (init?.method ?? 'GET') !== 'GET')
    expect(writes).toEqual([])
  })

  it('says what to do without repeating the password', async () => {
    stubSupabase({ '/auth/v1/token': () => json({ error_code: 'invalid_credentials', msg: env.password }, 400) })
    const error = await keepAwake(env).catch((e: Error) => e)
    expect(String(error)).toContain('Staging data')
    expect(String(error)).toContain('HTTP 400 invalid_credentials')
    expect(String(error)).not.toContain(env.password)
  })

  it('fails when the test person sees no data or the project does not answer', async () => {
    stubSupabase({ '/rest/v1/workouts': () => json([]) })
    await expect(keepAwake(env)).rejects.toThrow('read workouts: no rows')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    await expect(keepAwake(env)).rejects.toThrow('paused')
    stubSupabase({ '/auth/v1/token': () => new Response('paused', { status: 540 }) })
    await expect(keepAwake(env)).rejects.toThrow('paused')
  })
})
