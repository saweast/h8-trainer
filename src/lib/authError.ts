const KEY = 'h8.authError'

/**
 * A failed sign-in comes back as `?error_description=…` (or in the hash). The app root then sends
 * a signed-out visitor to /login, which would drop the query; keep the message for the login page.
 * Runs once, before the Supabase client reads the URL.
 */
export function captureAuthError(): void {
  try {
    const search = new URLSearchParams(window.location.search)
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const message = search.get('error_description') ?? hash.get('error_description')
    if (message) window.sessionStorage.setItem(KEY, message)
  } catch {
    // no storage: the login page just won't explain
  }
}

/** The message captured by captureAuthError(), once. */
export function takeAuthError(): string | null {
  try {
    const message = window.sessionStorage.getItem(KEY)
    window.sessionStorage.removeItem(KEY)
    return message
  } catch {
    return null
  }
}

/** Supabase's answer for a banned (blocked) account: "User is banned". */
export function isBannedError(error: unknown): boolean {
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : ''
  return /banned/i.test(message)
}
