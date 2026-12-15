// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { chooseVersion, stepsBack, summary } from './rollback.mjs'

const A = { tag: 'v2026.12.14', sha: 'a'.repeat(40) }
const B = { tag: 'v2026.12.20', sha: 'b'.repeat(40) }
const C = { tag: 'v2026.12.28', sha: 'c'.repeat(40) }
const released = [C, B, A]
/** History a > b > c > d, oldest first. */
const ancestor = (older: string, newer: string) => older <= newer
const choose = (wanted: string, live: string | null, list = released) =>
  chooseVersion({ wanted, released: list, live: live ? { sha: live } : null, ancestor })

describe('choosing the version', () => {
  it('goes to the release before the live one when the field is empty', () => {
    expect(choose('', C.sha)).toBe(B)
    // Live after an earlier rollback.
    expect(choose('', B.sha)).toBe(A)
    // Published, but the tag step failed: the newest tag is the one before it.
    expect(choose('', 'd'.repeat(40))).toBe(C)
  })

  it('treats two releases of one commit as one version', () => {
    expect(choose('', C.sha, [{ tag: 'v2026.12.28-2', sha: C.sha }, ...released])).toBe(B)
  })

  it('takes any release by name, also the live one', () => {
    expect(choose(A.tag, C.sha)).toBe(A)
    expect(choose(C.tag, C.sha)).toBe(C)
    expect(choose(A.tag, null)).toBe(A)
  })

  it('says why it cannot choose, with the versions there are', () => {
    expect(() => choose('', A.sha)).toThrow('no release before the live version')
    expect(() => choose('', null)).toThrow('write the version to bring back')
    expect(() => choose('v2026.12.15', C.sha)).toThrow('v2026.12.28, v2026.12.20, v2026.12.14')
  })

  it('never repeats free text in the log', () => {
    for (const wanted of ['main', '::add-mask::x', 'v2026.12.14; rm -rf /', '$(id)']) {
      expect(() => choose(wanted, C.sha)).toThrow('must look like')
      expect(() => choose(wanted, C.sha)).not.toThrow(wanted)
    }
  })

  it('counts versions, not tags', () => {
    expect(stepsBack(B.sha, [C.sha, C.sha, B.sha, A.sha], ancestor)).toBe(1)
    expect(stepsBack(A.sha, [C.sha, B.sha, A.sha, C.sha], ancestor)).toBe(2)
    expect(stepsBack(C.sha, [C.sha, B.sha], ancestor)).toBe(0)
  })
})

describe('rollback summary', () => {
  const plan = {
    target: B,
    live: { ...C, at: '2026-12-28T10:00:00Z' },
    commits: { direction: 'back' as const, list: ['feat(goals): weekly goals'] },
    migrations: [] as string[],
    steps: 1,
  }

  it('shows what disappears and that the database stays', () => {
    const text = summary(plan)
    expect(text).toContain('## Rollback to v2026.12.20')
    expect(text).toContain('**Live now:** v2026.12.28')
    expect(text).toContain('### Disappears from the site (1)\n\n- feat(goals): weekly goals')
    expect(text).toContain('Not rolled back')
    expect(text).toContain('this version fits it')
    expect(text).toContain('before the next release')
  })

  it('warns about newer migrations only beyond the version they keep working', () => {
    const migrations = ['20261218000040_goals.sql']
    expect(summary({ ...plan, migrations })).toContain('must keep that version working')
    expect(summary({ ...plan, migrations })).not.toContain('Check before approving')
    expect(summary({ ...plan, migrations, steps: 2 })).toContain('**Check before approving:** this is 2 versions back')
  })

  it('copes with the live version chosen again, a newer one and an unknown one', () => {
    expect(summary({ ...plan, target: C, commits: { direction: 'back', list: [] } })).toContain('already live')
    expect(summary({ ...plan, commits: { direction: 'forward', list: ['x'] } })).toContain('### Comes to the site (1)')
    const unknown = summary({ ...plan, live: null, commits: null })
    expect(unknown).toContain('**Live now:** unknown')
    expect(unknown).not.toContain('from the site')
  })
})
