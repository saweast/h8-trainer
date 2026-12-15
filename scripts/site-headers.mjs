// Response headers of the site, as the text of dist/_headers: Cloudflare reads that file when it publishes
// the site and does not serve it. vite.config.ts writes it at build time, because two things differ per
// build: the Supabase project the app talks to, and staging's ban on search engines.
//
// Keep everything in one `/*` block. Cloudflare joins the values of a header that is set twice with a comma,
// and wrangler's parser for Pages drops the first of two blocks with the same path.

/**
 * Report-Only: browsers write what the policy would block to the console and block nothing. To enforce it,
 * change this to 'Content-Security-Policy' after Google sign-in and an exercise video worked on staging
 * without a CSP message in the console.
 */
const CSP_HEADER = 'Content-Security-Policy-Report-Only'

/** Everything the app loads. A new outside address has to be added here, or the browser will block it. */
const policy = (supabaseOrigin) => ({
  'default-src': ["'self'"],
  // Google's sign-in button (src/features/auth/googleIdentity.ts). These /gsi/ addresses are the ones its
  // setup guide asks for.
  'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
  // 'unsafe-inline': the drawers, toasts and charts add their own <style> elements.
  'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
  // Vite puts small files into the CSS as data: addresses.
  'font-src': ["'self'", 'data:'],
  // Google profile photos and YouTube previews (src/lib/youtube.ts).
  'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com', 'https://i.ytimg.com'],
  // Only this build's own Supabase project: with *.supabase.co, injected code could send the session token
  // to a project of its author.
  'connect-src': ["'self'", ...(supabaseOrigin ? [supabaseOrigin] : []), 'https://accounts.google.com/gsi/'],
  'frame-src': ['https://www.youtube-nocookie.com', 'https://accounts.google.com/gsi/'],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
})

/**
 * @param {{ supabaseUrl?: string, staging: boolean }} site no supabaseUrl: a build in demo mode
 * @returns {string} the text of dist/_headers
 */
export function siteHeaders({ supabaseUrl, staging }) {
  const csp = Object.entries(policy(supabaseUrl ? new URL(supabaseUrl).origin : null))
    .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
    .join('; ')
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    // The default of today's browsers, written down for the older ones: other sites see only the domain, never
    // an address with an invite code. Not stricter, YouTube refuses to play without a referrer.
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Enforced from the start, unlike frame-ancestors in the policy below.
    'X-Frame-Options': 'DENY',
    [CSP_HEADER]: csp,
    ...(staging ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
  }
  return ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join('\n')
}
