import { afterEach, describe, expect, it, vi } from 'vitest'

async function featuresIn(mode: string) {
  vi.stubEnv('MODE', mode)
  vi.resetModules()
  return (await import('./features')).features
}

afterEach(() => vi.unstubAllEnvs())

describe('features', () => {
  it('shows achievements and leaderboards on staging', async () => {
    expect(await featuresIn('staging')).toEqual({ achievements: true, leaderboard: true })
  })

  // Showing them to clients is the owner's decision: changing this test is part of it.
  it.each(['production', 'development'])('hides them in %s', async (mode) => {
    expect(await featuresIn(mode)).toEqual({ achievements: false, leaderboard: false })
  })
})
