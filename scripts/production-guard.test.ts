// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { hostingProblems, productionProblems, productionSiteProblems } from './production-guard.mjs'
import { PRODUCTION_REF } from './staging-guard.mjs'

const url = `https://${PRODUCTION_REF}.supabase.co`
const pooler = (ref: string, password = 'p%40ss') =>
  `postgresql://postgres.${ref}:${password}@aws-0-eu-central-2.pooler.supabase.com:5432/postgres`
const STAGING = 'qwelkbzzlptfcivihzvl'

describe('productionProblems', () => {
  it('lets the production site and database through', () => {
    expect(productionProblems({ url, dbUrl: pooler(PRODUCTION_REF) })).toEqual([])
  })

  it('refuses the staging database or site', () => {
    expect(productionProblems({ url, dbUrl: pooler(STAGING) })).toEqual(['PRODUCTION_DB_URL is not the production project'])
    expect(productionProblems({ url: `https://${STAGING}.supabase.co`, dbUrl: pooler(PRODUCTION_REF) })).toEqual([
      expect.stringContaining('VITE_SUPABASE_URL is not the production project'),
    ])
  })

  it('names the copy-paste mistake without repeating the value', () => {
    const secret = 'only-the-password'
    const [problem] = productionProblems({ url, dbUrl: secret })
    expect(problem).toContain('PRODUCTION_DB_URL is not a connection string')
    expect(problem).not.toContain(secret)
    expect(productionProblems({ url, dbUrl: pooler(PRODUCTION_REF, '[YOUR-PASSWORD]') })).toEqual([
      expect.stringContaining('placeholder'),
    ])
    expect(productionProblems({ url, dbUrl: pooler(PRODUCTION_REF).replace(':5432', ':6543') })).toEqual([
      expect.stringContaining('PRODUCTION_DB_URL is the Transaction pooler'),
    ])
    expect(productionProblems({ url })).toEqual(['PRODUCTION_DB_URL is missing'])
  })
})

describe('productionSiteProblems', () => {
  it('needs no database address, only the production site values', () => {
    expect(productionSiteProblems({ url, anonKey: 'sb_publishable_x' })).toEqual([])
    expect(productionSiteProblems({ url: `https://${STAGING}.supabase.co`, anonKey: 'sb_publishable_x' })).toEqual([
      expect.stringContaining('VITE_SUPABASE_URL is not the production project'),
    ])
    expect(productionSiteProblems({})).toHaveLength(2)
  })

  it('never builds a secret key into the site, and does not repeat it', () => {
    const [problem] = productionSiteProblems({ url, anonKey: 'sb_secret_x' })
    expect(problem).toContain('publishable')
    expect(problem).not.toContain('sb_secret_x')
  })
})

describe('hostingProblems', () => {
  it('needs the Cloudflare token and a well-formed account id', () => {
    expect(hostingProblems({ token: 'x', account: '0123456789abcdef'.repeat(2) })).toEqual([])
    // GitHub passes a name that is not set as an empty string.
    expect(hostingProblems({ token: '', account: '' })).toEqual(['CLOUDFLARE_API_TOKEN is missing', 'CLOUDFLARE_ACCOUNT_ID is missing'])
    expect(hostingProblems({ token: 'x', account: 'h8-trainer.com' })).toEqual([expect.stringContaining('CLOUDFLARE_ACCOUNT_ID must be')])
  })
})
