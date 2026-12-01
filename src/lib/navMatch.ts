/** Whether `pathname` is one of `prefixes` or a page under one of them. */
export function isUnder(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/**
 * Pages outside a tab's own path that still belong to it, so the tab stays lit:
 * the leaderboard and body measurements under Progress, achievements under Profile — and for a
 * trainer, a client's pages (`?athlete=`) under Clients.
 */
export function extraTabPaths(mode: 'athlete' | 'trainer', search: string): Record<string, readonly string[]> {
  if (mode === 'athlete') {
    return { '/progress': ['/leaderboard', '/body'], '/profile': ['/achievements'] }
  }
  const forClient = new URLSearchParams(search).has('athlete')
  return {
    '/trainer': forClient ? ['/trainer/clients', '/achievements', '/body'] : ['/trainer/clients'],
    '/profile': forClient ? [] : ['/achievements'],
  }
}
