/**
 * Navigation state that keeps the scroll position, for a screen that only swaps its own URL,
 * e.g. a saved draft trading `/templates/new` for its id. Every other navigation opens at the top
 * (see `ScrollToTop`).
 */
export const KEEP_SCROLL = { keepScroll: true } as const

export function keepsScroll(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as { keepScroll?: unknown }).keepScroll === true
}
