import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { keepsScroll } from '@/lib/keepScroll'

/**
 * Every new screen opens at the top. Without this the window keeps the old screen's offset, so
 * leaving a long list scrolled far down could show an empty (black) stretch below a short page.
 * Back and forward are left to the browser, which puts the reader where they were.
 */
export function ScrollToTop() {
  const { pathname, state } = useLocation()
  const navigationType = useNavigationType()
  const keep = keepsScroll(state)
  const shown = useRef(pathname)

  // Layout effect: the new screen is painted already at the top, never at the old offset.
  useLayoutEffect(() => {
    if (shown.current === pathname) return // first render, or only the query changed
    shown.current = pathname
    if (navigationType === 'POP' || keep) return
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, navigationType, keep])

  return null
}
