// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { STAGING_PERSONAS } from '../../src/features/auth/stagingPersonas'
import { DEMO_PASSWORD } from '../demo/env.mjs'
import { CAST } from '../demo/seed.mjs'
import { resetSql, rolesSql, seedProblems } from './seed.mjs'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('staging seed', () => {
  it('offers exactly the seeded people on the login screen', () => {
    const seeded = Object.values(CAST).map(({ email, name }) => ({ email, name }))
    const offered = STAGING_PERSONAS.map(({ email, name }) => ({ email, name }))
    expect(offered).toHaveLength(seeded.length)
    expect(offered).toEqual(expect.arrayContaining(seeded))
  })

  it('deletes only the test people', () => {
    const emails = resetSql().match(/'[^']+@[^']+'/g)
    expect(emails).toHaveLength(Object.keys(CAST).length)
    expect(emails?.every((e) => e.endsWith("@demo.h8'"))).toBe(true)
  })

  it('puts nothing but ids into the SQL', () => {
    const links = [{ athleteId: B, since: new Date(0) }]
    expect(rolesSql({ trainerId: A, adminId: B, links })).toContain(`('${A}', '${B}', '1970-01-01T00:00:00.000Z')`)
    expect(() => rolesSql({ trainerId: "x'; drop table public.sets; --", adminId: B, links })).toThrow('not a uuid')
  })

  it('checks its own settings without printing them', () => {
    const ok = { secretKey: 'sb_secret_abc', password: 'long-enough-1' }
    expect(seedProblems(ok)).toEqual([])
    expect(seedProblems({})).toHaveLength(2)
    expect(seedProblems({ ...ok, secretKey: 'sb_publishable_abc' })).toEqual([expect.stringContaining('sb_secret_')])
    expect(seedProblems({ ...ok, password: 'short' })).toEqual([expect.stringContaining('10 characters')])
    expect(seedProblems({ ...ok, password: 'long-enough-1\n' })).toEqual([expect.stringContaining('line break')])
    const [problem] = seedProblems({ ...ok, password: DEMO_PASSWORD })
    expect(problem).toContain('demo password')
    expect(problem).not.toContain(DEMO_PASSWORD)
  })
})
