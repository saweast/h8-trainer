// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { youtubeEmbedUrl, youtubeThumbUrl } from '@/lib/youtube'
import { siteHeaders } from './site-headers.mjs'
import { PRODUCTION_REF } from './staging-guard.mjs'

const root = path.resolve(import.meta.dirname, '..')
const PRODUCTION = `https://${PRODUCTION_REF}.supabase.co`
const STAGING = 'https://abcdefghijklmnopqrst.supabase.co'

/** The blocks of a _headers file: path → its header lines. */
function parse(text: string) {
  const blocks: { path: string; headers: [string, string][] }[] = []
  for (const line of text.split('\n').filter(Boolean)) {
    if (line.startsWith('/')) blocks.push({ path: line, headers: [] })
    else {
      const [, name, value] = line.match(/^ {2}([\w-]+): (.+)$/)!
      blocks.at(-1)!.headers.push([name, value])
    }
  }
  return blocks
}
const headersOf = (text: string) => Object.fromEntries(parse(text)[0].headers)
const policyOf = (text: string): Record<string, string[]> =>
  Object.fromEntries(
    headersOf(text)['Content-Security-Policy'].split('; ').map((directive) => {
      const [name, ...sources] = directive.split(' ')
      return [name, sources]
    }),
  )

describe('a build', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'h8-headers-'))
  const out = (mode: string) => path.join(tmp, mode)
  const headers = (mode: string) => readFileSync(path.join(out(mode), '_headers'), 'utf8')
  const worker = (mode: string) => readFileSync(path.join(out(mode), 'sw.js'), 'utf8')

  beforeAll(async () => {
    for (const [mode, url] of [['production', PRODUCTION], ['staging', STAGING]]) {
      // Set in the environment, as in CI: wins over a developer's .env.local.
      vi.stubEnv('VITE_SUPABASE_URL', url)
      vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test')
      await build({
        root,
        mode,
        logLevel: 'error',
        // Without the photos of public/: nothing here reads them.
        build: { outDir: out(mode), emptyOutDir: true, copyPublicDir: false },
      })
    }
    vi.unstubAllEnvs()
  }, 60_000)
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  it('keeps staging out of search results, and never production', () => {
    expect(headersOf(headers('staging'))['X-Robots-Tag']).toBe('noindex, nofollow')
    expect(headers('production')).not.toMatch(/robots|noindex/i)
  })

  it('sends the same headers on both sites apart from that and the Supabase project', () => {
    const { 'X-Robots-Tag': _, ...staging } = headersOf(headers('staging').replaceAll(STAGING, PRODUCTION))
    expect(headersOf(headers('production'))).toEqual(staging)
    expect(policyOf(headers('production'))['connect-src']).toContain(PRODUCTION)
    expect(policyOf(headers('staging'))['connect-src']).toContain(STAGING)
  })

  it('is the only source of _headers', () => {
    // A copy in one of these folders would replace the built file.
    expect(existsSync(path.join(root, 'staging/_headers'))).toBe(false)
    expect(existsSync(path.join(root, 'public/_headers'))).toBe(false)
  })

  it('does not ask phones to save _headers, which Cloudflare does not serve', () => {
    for (const mode of ['production', 'staging']) {
      const [, list] = worker(mode).match(/^self\.__H8_PRECACHE__ = (.+)$/m)!
      expect(JSON.parse(list)).toContain('/index.html')
      expect(list).not.toContain('_headers')
    }
  })
})

describe('siteHeaders', () => {
  const text = siteHeaders({ supabaseUrl: `${PRODUCTION}/`, staging: true })

  it('fits what Cloudflare accepts', () => {
    const blocks = parse(text)
    // Two blocks for the same path would be merged or dropped, depending on the version of wrangler.
    expect(blocks.map((b) => b.path)).toEqual(['/*'])
    const names = blocks[0].headers.map(([name]) => name.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
    // Longer lines are ignored with a warning only.
    for (const line of text.split('\n')) expect(line.length).toBeLessThan(2000)
  })

  it('forbids framing and guessing file types', () => {
    expect(headersOf(text)).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    })
  })

  // A missing script is answered with index.html and status 200: a long cache would keep that page in its place.
  it('sets no cache time', () => {
    expect(text).not.toMatch(/cache-control/i)
  })

  it('allows the addresses the app loads', () => {
    const policy = policyOf(text)
    expect(policy['frame-src']).toContain(new URL(youtubeEmbedUrl('x')).origin)
    expect(policy['img-src']).toContain(new URL(youtubeThumbUrl('x')).origin)
    const google = readFileSync(path.join(root, 'src/features/auth/googleIdentity.ts'), 'utf8')
    expect(policy['script-src']).toContain(google.match(/GIS_SRC = '(.+)'/)![1])
    expect(policy['connect-src']).toContain(PRODUCTION)
  })

  it('lets scripts and requests go to exact addresses only', () => {
    const policy = policyOf(text)
    expect(policy['script-src'].join(' ')).not.toMatch(/unsafe|\*|data:|blob:/)
    expect(policy['connect-src'].join(' ')).not.toContain('*')
  })

  it('blocks, not only reports', () => {
    expect(text).not.toMatch(/report-only/i)
  })

  it('works without Supabase (demo mode)', () => {
    expect(policyOf(siteHeaders({ staging: false }))['connect-src']).toEqual(["'self'", 'https://accounts.google.com/gsi/'])
  })
})
