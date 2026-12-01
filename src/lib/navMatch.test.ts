import { describe, expect, it } from 'vitest'
import { extraTabPaths, isUnder } from './navMatch'

describe('isUnder', () => {
  it('matches the path itself and pages under it, not look-alikes', () => {
    expect(isUnder('/achievements', ['/achievements'])).toBe(true)
    expect(isUnder('/trainer/clients/abc', ['/trainer/clients'])).toBe(true)
    expect(isUnder('/achievementsX', ['/achievements'])).toBe(false)
    expect(isUnder('/body', [])).toBe(false)
  })
})

describe('extraTabPaths', () => {
  it('keeps Progress and Profile lit on their sub-pages for an athlete', () => {
    const extra = extraTabPaths('athlete', '')
    expect(isUnder('/leaderboard', extra['/progress'])).toBe(true)
    expect(isUnder('/body', extra['/progress'])).toBe(true)
    expect(isUnder('/achievements', extra['/profile'])).toBe(true)
  })

  it("lights Clients for a client's pages and Profile for the trainer's own", () => {
    const client = extraTabPaths('trainer', '?athlete=a1')
    expect(isUnder('/achievements', client['/trainer'])).toBe(true)
    expect(isUnder('/body', client['/trainer'])).toBe(true)
    expect(isUnder('/achievements', client['/profile'])).toBe(false)

    const own = extraTabPaths('trainer', '')
    expect(isUnder('/achievements', own['/profile'])).toBe(true)
    expect(isUnder('/achievements', own['/trainer'])).toBe(false)
    expect(isUnder('/trainer/clients/a1', own['/trainer'])).toBe(true)
  })
})
