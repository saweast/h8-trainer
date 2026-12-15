// Stops a release (.github/workflows/release.yml) whose site or database settings are not the production
// project's, so production migrations can never land on staging or on a mistyped project. A rollback
// (rollback.yml) publishes only the site, so it checks only the site's settings.
// Messages never include the values themselves: CI logs of this repository are public.
import { fileURLToPath } from 'node:url'
import { API_URL, PASSWORD_PLACEHOLDER, POOLER_URL, PRODUCTION_REF, databaseUrlMistake } from './staging-guard.mjs'

const urlProblems = (url) =>
  url?.match(API_URL)?.[1] === PRODUCTION_REF
    ? []
    : ['VITE_SUPABASE_URL is not the production project, so the site would not match the database']

/**
 * @param {{ url?: string, anonKey?: string }} env
 * @returns {string[]} empty when a production site may be built from these values
 */
export function productionSiteProblems({ url, anonKey }) {
  const problems = urlProblems(url)
  if (!anonKey?.startsWith('sb_publishable_')) {
    problems.push('VITE_SUPABASE_ANON_KEY must be the publishable key (sb_publishable_...), it is visible to everyone')
  }
  return problems
}

/**
 * @param {{ url?: string, dbUrl?: string }} env
 * @returns {string[]} empty when the release may go ahead
 */
export function productionProblems({ url, dbUrl }) {
  const problems = urlProblems(url)
  if (!dbUrl) problems.push('PRODUCTION_DB_URL is missing')
  else if (PASSWORD_PLACEHOLDER.test(dbUrl)) {
    problems.push('PRODUCTION_DB_URL still has the [YOUR-...PASSWORD] placeholder, put the database password there')
  } else {
    const ref = dbUrl.match(POOLER_URL)?.[1]
    if (!ref) problems.push(databaseUrlMistake(dbUrl, 'PRODUCTION_DB_URL'))
    else if (ref !== PRODUCTION_REF) problems.push('PRODUCTION_DB_URL is not the production project')
  }
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = productionProblems({ url: process.env.VITE_SUPABASE_URL, dbUrl: process.env.SUPABASE_DB_URL })
  for (const problem of problems) console.log(`::error title=Production config::${problem}`)
  if (problems.length) {
    console.log('Set the values in GitHub: Settings > Environments > production (names are listed in README).')
    process.exit(1)
  }
  console.log('Production config points at the production project.')
}
