import { act, render } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, useNavigate, type NavigateFunction, type To, type NavigateOptions } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { KEEP_SCROLL } from '@/lib/keepScroll'
import { ScrollToTop } from './ScrollToTop'

const nav: { current: NavigateFunction | null } = { current: null }
function GrabNavigate() {
  const navigate = useNavigate()
  useEffect(() => {
    nav.current = navigate
  }, [navigate])
  return null
}
function navigate(to: To | number, options?: NavigateOptions) {
  return typeof to === 'number' ? nav.current!(to) : nav.current!(to, options)
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScrollToTop />
      <GrabNavigate />
    </MemoryRouter>,
  )
}

const scrollTo = vi.fn()

describe('ScrollToTop', () => {
  beforeEach(() => {
    scrollTo.mockClear()
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo
  })

  it('leaves the first screen where the browser put it', () => {
    renderAt('/exercises')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('opens a new screen at the top', async () => {
    renderAt('/exercises')
    await act(() => navigate('/profile'))
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })
  })

  it('opens the screen a redirect lands on at the top', async () => {
    renderAt('/templates/t1')
    await act(() => navigate('/templates', { replace: true }))
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })

  it('stays put when only the query changes', async () => {
    renderAt('/admin/content')
    await act(() => navigate('/admin/content?kind=plans'))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('leaves back and forward to the browser', async () => {
    renderAt('/exercises')
    await act(() => navigate('/exercises/e1'))
    scrollTo.mockClear()
    await act(() => navigate(-1))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('stays put when a saved draft swaps its own URL', async () => {
    renderAt('/templates/new')
    await act(() => navigate('/templates/t1', { replace: true, state: KEEP_SCROLL }))
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
