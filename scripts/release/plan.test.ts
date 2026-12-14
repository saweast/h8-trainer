// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { migrationChanges, nextTag, summary } from './plan.mjs'

const base = {
  tag: 'v2026.12.14',
  sha: 'a'.repeat(40),
  live: { sha: 'b'.repeat(40), at: '2026-12-12T23:45:55Z' },
  commits: ['feat(workout): continue a finished workout'],
  migrations: { added: [], changed: [] },
  staging: { state: 'success' as const, url: 'https://github.com/run/1' },
}

describe('release plan', () => {
  it('names versions by the Kyiv date, numbering repeats', () => {
    // 23:30 UTC on the 13th is already the 14th in Kyiv.
    const now = new Date('2026-12-13T23:30:00Z')
    expect(nextTag([], now)).toBe('v2026.12.14')
    expect(nextTag(['v2026.12.14'], now)).toBe('v2026.12.14-2')
    expect(nextTag(['v2026.12.14', 'v2026.12.14-2'], now)).toBe('v2026.12.14-3')
  })

  it('separates new migrations from edited ones, except the regenerated seed', () => {
    const diff = [
      'A\tsupabase/migrations/20261218000040_goals.sql',
      'M\tsupabase/migrations/20261104000004_seed_exercises.sql',
      'M\tsupabase/migrations/20261217000039_restore_planned.sql',
    ].join('\n')
    expect(migrationChanges(diff)).toEqual({
      added: ['20261218000040_goals.sql'],
      changed: ['20261217000039_restore_planned.sql'],
    })
    expect(migrationChanges('')).toEqual({ added: [], changed: [] })
  })

  it('asks for a backup only when the database changes', () => {
    expect(summary(base)).toContain('No new migrations')
    expect(summary(base)).not.toContain('npm run backup')
    const withMigration = summary({ ...base, migrations: { added: ['20261218000040_goals.sql'], changed: [] } })
    expect(withMigration).toContain('`20261218000040_goals.sql`')
    expect(withMigration).toContain('npm run backup')
  })

  it('warns when the commit has not passed staging', () => {
    expect(summary(base)).toContain('**Staging:** passed')
    expect(summary({ ...base, staging: { state: 'missing' } })).toContain('was not checked on staging')
    expect(summary({ ...base, staging: { state: 'failure', url: 'u' } })).toContain('FAILED')
  })

  it('copes with an unknown live version', () => {
    const text = summary({ ...base, live: null, commits: null, migrations: null })
    expect(text).toContain('**Live now:** unknown')
    expect(text).toContain('migrations step lists what it applies')
    expect(text).not.toContain('### Changes')
  })
})
