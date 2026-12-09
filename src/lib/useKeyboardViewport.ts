import { useSyncExternalStore } from 'react'

/**
 * The part of the screen the on-screen keyboard leaves visible, in the coordinates `position:
 * fixed` uses (the layout viewport), in CSS px.
 */
export interface KeyboardViewport {
  /** Top edge of the visible area. */
  top: number
  /** Distance from the bottom of the layout viewport to the top of the keyboard. */
  bottom: number
  /** Height of the visible area. */
  height: number
}

/** Anything shorter is browser chrome (Safari's toolbar collapsing), not a keyboard. */
const MIN_KEYBOARD_PX = 120

let snapshot: KeyboardViewport | null = null
const listeners = new Set<() => void>()

/**
 * On iOS and in Chrome the keyboard shrinks the visual viewport, not the layout one. Safari may
 * also scroll the page to bring the focused field into view, which moves the visible area down
 * the layout viewport (offsetTop); a fixed element has to follow both to stay on screen.
 */
function read(): KeyboardViewport | null {
  const vv = window.visualViewport
  // pinch zoom shrinks the visual viewport too: leave that alone
  if (!vv || Math.abs(vv.scale - 1) > 0.01) return null
  if (window.innerHeight - vv.height < MIN_KEYBOARD_PX) return null
  const top = Math.round(vv.offsetTop)
  const height = Math.round(vv.height)
  const bottom = Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height))
  if (snapshot && snapshot.top === top && snapshot.height === height && snapshot.bottom === bottom) return snapshot
  return { top, height, bottom }
}

function update() {
  const next = read()
  if (next === snapshot) return
  snapshot = next
  listeners.forEach((l) => l())
}

function subscribe(onChange: () => void) {
  if (listeners.size === 0) {
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    snapshot = read()
  }
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) {
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }
}

function getSnapshot() {
  // nobody listens yet (first render): nothing keeps the cached value fresh
  if (listeners.size === 0) snapshot = read()
  return snapshot
}

/** Where the screen is still visible while the on-screen keyboard is open; null while it is closed. */
export function useKeyboardViewport(): KeyboardViewport | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null)
}
