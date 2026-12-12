// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PRODUCTION_REF, stagingDatabaseProblems, stagingSiteProblems } from './staging-guard.mjs'

const REF = 'abcdefghijklmnopqrst'
const OTHER_REF = 'tsrqponmlkjihgfedcba'
const url = `https://${REF}.supabase.co`
const anonKey = 'sb_publishable_test'
const pooler = (ref: string, password = 'pass', port = 5432) =>
  `postgresql://postgres.${ref}:${password}@aws-0-eu-central-1.pooler.supabase.com:${port}/postgres`

describe('stagingSiteProblems', () => {
  it('accepts a separate project with its publishable key', () => {
    expect(stagingSiteProblems({ url, anonKey })).toEqual([])
    expect(stagingSiteProblems({ url: `${url}/`, anonKey })).toEqual([])
  })

  it('refuses the production project', () => {
    expect(stagingSiteProblems({ url: `https://${PRODUCTION_REF}.supabase.co`, anonKey })).toEqual([
      expect.stringContaining('PRODUCTION'),
    ])
  })

  it('refuses missing values, which would build the demo mode', () => {
    expect(stagingSiteProblems({})).toHaveLength(2)
    expect(stagingSiteProblems({ url: '', anonKey: '' })).toHaveLength(2)
  })

  it('refuses a secret key without printing it', () => {
    const [problem] = stagingSiteProblems({ url, anonKey: 'sb_secret_hidden' })
    expect(problem).toContain('publishable')
    expect(problem).not.toContain('hidden')
  })
})

describe('stagingDatabaseProblems', () => {
  it("accepts the site's own session pooler", () => {
    expect(stagingDatabaseProblems({ url, dbUrl: pooler(REF) })).toEqual([])
    expect(stagingDatabaseProblems({ url, dbUrl: pooler(REF, 'p%40ss') })).toEqual([])
  })

  it('refuses production however the address is written', () => {
    for (const dbUrl of [
      pooler(PRODUCTION_REF),
      pooler(PRODUCTION_REF, 'p@ss'),
      `postgresql://postgres:pass@db.${PRODUCTION_REF}.supabase.co:5432/postgres`,
    ]) {
      expect(stagingDatabaseProblems({ url, dbUrl })).toEqual([expect.stringContaining('PRODUCTION')])
    }
  })

  it('refuses a database of another project', () => {
    expect(stagingDatabaseProblems({ url, dbUrl: pooler(OTHER_REF) })).toEqual([expect.stringContaining('different projects')])
  })

  it('explains the usual copy-paste mistakes without printing the password', () => {
    expect(stagingDatabaseProblems({ url })).toHaveLength(1)
    for (const placeholder of ['[YOUR-PASSWORD]', '[YOUR-DATABASE-PASSWORD]']) {
      expect(stagingDatabaseProblems({ url, dbUrl: pooler(REF, placeholder) })[0]).toContain('placeholder')
    }
    const direct = `postgresql://postgres:hunter2@db.${REF}.supabase.co:5432/postgres`
    for (const dbUrl of [direct, pooler(REF, 'hunter2', 6543), pooler(REF, 'hunter2@x')]) {
      const [problem] = stagingDatabaseProblems({ url, dbUrl })
      expect(problem).toContain('Session pooler')
      expect(problem).not.toContain('hunter2')
    }
  })
})
