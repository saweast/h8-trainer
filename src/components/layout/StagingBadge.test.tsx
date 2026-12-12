import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

async function renderBadge(mode: string) {
  vi.stubEnv('MODE', mode)
  vi.resetModules()
  const { StagingBadge } = await import('./StagingBadge')
  render(<StagingBadge />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('StagingBadge', () => {
  it('marks the staging build', async () => {
    await renderBadge('staging')
    expect(screen.getByText('STAGING')).toBeInTheDocument()
  })

  it('never shows in production', async () => {
    await renderBadge('production')
    expect(screen.queryByText('STAGING')).not.toBeInTheDocument()
  })
})
