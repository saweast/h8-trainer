// Stops a staging build or migration that would touch the production database. Used by the Vite
// staging build (vite.config.ts) and, run directly, by .github/workflows/staging.yml.
// Messages never include the values themselves: CI logs of this repository are public.
import { fileURLToPath } from 'node:url'

/** The project behind h8-trainer.com. Not a secret: its address ships in the site's JavaScript. */
export const PRODUCTION_REF = 'thdjnetzetkoznsbguyz'

const API_URL = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/
// Session pooler only: the direct host is IPv6-only, which GitHub's runners can't reach, and the
// transaction pooler (port 6543) is not meant for migrations.
const POOLER_URL = /^postgres(?:ql)?:\/\/postgres\.([a-z0-9]{20}):[^@/?#\s]+@[a-z0-9.-]+\.pooler\.supabase\.com:5432\/postgres(?:\?\S*)?$/
// Supabase copies the string with [YOUR-PASSWORD] or [YOUR-DATABASE-PASSWORD] in it.
const PASSWORD_PLACEHOLDER = /\[YOUR-[A-Z-]*PASSWORD\]/i

/**
 * What is wrong with the values a staging site would be built from; empty when they are safe.
 * @param {{ url?: string, anonKey?: string }} env
 * @returns {string[]}
 */
export function stagingSiteProblems({ url, anonKey }) {
  const problems = []
  const ref = url?.match(API_URL)?.[1]
  if (!url) problems.push('Supabase URL is missing')
  else if (!ref) problems.push('Supabase URL must look like https://<project-ref>.supabase.co')
  else if (ref === PRODUCTION_REF) problems.push('Supabase URL is the PRODUCTION project')
  if (!anonKey) problems.push('Supabase publishable key is missing')
  else if (!anonKey.startsWith('sb_publishable_')) {
    problems.push('Supabase key must be the publishable one (sb_publishable_...), it is visible to everyone')
  }
  return problems
}

/**
 * Same for the connection string the migrations use: it must be the staging site's own database.
 * @param {{ url?: string, dbUrl?: string }} env
 * @returns {string[]}
 */
export function stagingDatabaseProblems({ url, dbUrl }) {
  if (!dbUrl) return ['database connection string is missing']
  // Looked up anywhere in the string, so a malformed address can't hide the project.
  if (dbUrl.includes(PRODUCTION_REF)) return ['database connection string is the PRODUCTION project']
  if (PASSWORD_PLACEHOLDER.test(dbUrl)) return ['put the database password in place of the [YOUR-...PASSWORD] placeholder']
  const ref = dbUrl.match(POOLER_URL)?.[1]
  if (!ref) {
    return [
      'database connection string must be the Session pooler one ' +
        '(postgresql://postgres.<project-ref>:<password>@....pooler.supabase.com:5432/postgres); ' +
        'special characters in the password must be percent-encoded',
    ]
  }
  if (ref !== url?.match(API_URL)?.[1]) return ['database connection string and Supabase URL are different projects']
  return []
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = {
    url: process.env.VITE_SUPABASE_URL,
    anonKey: process.env.VITE_SUPABASE_ANON_KEY,
    dbUrl: process.env.SUPABASE_DB_URL,
  }
  const problems = [...stagingSiteProblems(env), ...stagingDatabaseProblems(env)]
  for (const problem of problems) console.log(`::error title=Staging config::${problem}`)
  if (problems.length) {
    console.log('Set the values in GitHub: Settings > Environments > staging (names are listed in README).')
    process.exit(1)
  }
  console.log('Staging config is complete and does not point at production.')
}
