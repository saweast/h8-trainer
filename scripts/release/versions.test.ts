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

  it('says "unknown" for a site that is down or has no version.json', async () => {
    const answers = [
      () => Promise.reject(new TypeError('fetch failed')),
      () => Promise.resolve(new Response('', { status: 503 })),
      // Cloudflare sends the app's page for a file it does not have.
      () => Promise.resolve(new Response('<!doctype html>', { status: 200 })),
    ]
    for (const answer of answers) {
      vi.stubGlobal('fetch', vi.fn(answer))
      expect(await liveVersion()).toBeNull()
    }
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
  const stamp = (run: string) => ({ sha: A, at: '', run })

  it('ends when the site serves the build of this run', async () => {
    const read = vi.fn().mockResolvedValueOnce(stamp('1')).mockResolvedValueOnce(null).mockResolvedValue(stamp('2'))
    expect(await waitForRun('2', { read, tries: 5, pauseMs: 0 })).toMatchObject({ sha: A })
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('does not take the same version from another run, or no answer, for success', async () => {
    expect(await waitForRun('2', { read: async () => stamp('1'), tries: 3, pauseMs: 0 })).toBeNull()
    expect(await waitForRun('', { read: async () => null, tries: 2, pauseMs: 0 })).toBeNull()
  })
})
