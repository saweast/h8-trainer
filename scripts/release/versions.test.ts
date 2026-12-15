// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForRun } from './confirm-live.mjs'
import { databaseVersion, liveVersion, newestFirst } from './versions.mjs'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
/** History a > b > c, oldest first. */
const ancestor = (older: string, newer: string) => older <= newer

afterEach(() => vi.unstubAllGlobals())

describe('versions of the site', () => {
  it('sorts releases by date, then by number', () => {
    expect(newestFirst(['v2026.12.14-2', 'v2026.12.14', 'v2027.01.03', 'v2026.12.14-10', 'v1-old'])).toEqual([
      'v2027.01.03',
      'v2026.12.14-10',
      'v2026.12.14-2',
      'v2026.12.14',
    ])
  })

  it('asks the site which commit it serves', async () => {
    const fetch = vi.fn((_url: string) => Promise.resolve(Response.json({ sha: A, at: '2026-12-15T10:00:00Z', run: '7' })))
    vi.stubGlobal('fetch', fetch)
    expect(await liveVersion()).toEqual({ sha: A, at: '2026-12-15T10:00:00Z' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('reads the deployments only for a site without version.json', async () => {
    const answers = (site: () => Promise<Response>) =>
      vi.fn((url: string) => {
        if (url.startsWith('https://h8-trainer.com/')) return site()
        if (url.includes('/statuses')) return Promise.resolve(Response.json([{ state: url.includes('/2/') ? 'failure' : 'success' }]))
        return Promise.resolve(Response.json([{ id: 2, sha: C, created_at: 'later' }, { id: 1, sha: B, created_at: 'earlier' }]))
      })
    vi.stubGlobal('fetch', answers(() => Promise.resolve(new Response('<!doctype html>', { status: 404 }))))
    expect(await liveVersion()).toEqual({ sha: B, at: 'earlier' })
    // After a rollback the deployments name the wrong commit, so a site that is down stays "unknown".
    vi.stubGlobal('fetch', answers(() => Promise.reject(new TypeError('fetch failed'))))
    expect(await liveVersion()).toBeNull()
    vi.stubGlobal('fetch', answers(() => Promise.resolve(new Response('', { status: 503 }))))
    expect(await liveVersion()).toBeNull()
  })

  it('knows the database stays ahead of a rolled back site', () => {
    const released = [{ sha: B }, { sha: A }]
    expect(databaseVersion(A, released, ancestor)).toBe(B)
    expect(databaseVersion(B, released, ancestor)).toBe(B)
    // Published, but the tag step failed.
    expect(databaseVersion(C, released, ancestor)).toBe(C)
    expect(databaseVersion(undefined, released, ancestor)).toBe(B)
    expect(databaseVersion(C, [], ancestor)).toBe(C)
  })
})

describe('waiting for the site', () => {
  const stamp = (run: string) => ({ status: 200, stamp: { sha: A, at: '', run } })

  it('ends when the site serves the build of this run', async () => {
    const read = vi.fn().mockResolvedValueOnce(stamp('1')).mockResolvedValueOnce({ status: 0, stamp: null }).mockResolvedValue(stamp('2'))
    expect(await waitForRun('2', { read, tries: 5, pauseMs: 0 })).toMatchObject({ sha: A })
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('does not take the same version from another run, or no answer, for success', async () => {
    expect(await waitForRun('2', { read: async () => stamp('1'), tries: 3, pauseMs: 0 })).toBeNull()
    expect(await waitForRun('', { read: async () => ({ status: 0, stamp: null }), tries: 2, pauseMs: 0 })).toBeNull()
  })
})
