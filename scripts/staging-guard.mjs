// Stops a staging build or migration that would touch the production database. Used by the Vite
// staging build (vite.config.ts) and, run directly, by .github/workflows/staging.yml. Its checks of a
// connection string are shared with scripts/production-guard.mjs.
// Messages never include the values themselves: CI logs of this repository are public.
import { fileURLToPath } from 'node:url'

/** The project behind h8-trainer.com. Not a secret: its address ships in the site's JavaScript. */
export const PRODUCTION_REF = 'thdjnetzetkoznsbguyz'

export const API_URL = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/
// Session pooler only: the direct host is IPv6-only, which GitHub's runners can't reach, and the
// transaction pooler (port 6543) is not meant for migrations.
export const POOLER_URL = /^postgres(?:ql)?:\/\/postgres\.([a-z0-9]{20}):[^@/?#\s]+@[a-z0-9.-]+\.pooler\.supabase\.com:5432\/postgres(?:\?\S*)?$/
// Supabase copies the string with [YOUR-PASSWORD] or [YOUR-DATABASE-PASSWORD] in it.
export const PASSWORD_PLACEHOLDER = /\[YOUR-[A-Z-]*PASSWORD\]/i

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
 * Names the copy-paste mistake: GitHub never shows a saved secret again, so "wrong format" alone leaves
 * the reader guessing.
 * @param {string} dbUrl
 * @param {string} name of the secret, as the reader sees it in GitHub
 */
export function databaseUrlMistake(dbUrl, name = 'STAGING_DB_URL') {
  if (!dbUrl.includes('://')) {
    return (
      `${name} is not a connection string. It looks like only the password was saved: paste the whole ` +
      'Session pooler string, from postgresql:// to /postgres, with the password inside it'
    )
  }
  if (/^[\s"'`]|[\s"'`]$/.test(dbUrl)) return `${name} has a space, line break or quote around it, remove it`
  if (!/^postgres(?:ql)?:\/\//.test(dbUrl)) return `${name} must start with postgresql://, remove what is before it`
  if (/@db\.[a-z0-9]+\.supabase\.co\b/.test(dbUrl)) {
    return `${name} is the Direct connection, which GitHub cannot reach: choose Session pooler in Supabase > Connect`
  }
  if (/\.pooler\.supabase\.com:6543\b/.test(dbUrl)) {
    return `${name} is the Transaction pooler (port 6543): choose Session pooler (port 5432) in Supabase > Connect`
  }
  return (
    `${name} must look like postgresql://postgres.<project-ref>:<password>@<host>.pooler.supabase.com:5432/postgres; ` +
    'if the password has @ / # or ?, write them as %40 %2F %23 %3F'
  )
}

/**
 * Same for the connection string the migrations use: it must be the staging site's own database.
 * @param {{ url?: string, dbUrl?: string }} env
 * @returns {string[]}
 */
export function stagingDatabaseProblems({ url, dbUrl }) {
  if (!dbUrl) return ['STAGING_DB_URL is missing']
  // Looked up anywhere in the string, so a malformed address can't hide the project.
  if (dbUrl.includes(PRODUCTION_REF)) return ['STAGING_DB_URL is the PRODUCTION project']
  if (PASSWORD_PLACEHOLDER.test(dbUrl)) return ['STAGING_DB_URL still has the [YOUR-...PASSWORD] placeholder, put the database password there']
  const ref = dbUrl.match(POOLER_URL)?.[1]
  if (!ref) return [databaseUrlMistake(dbUrl)]
  if (ref !== url?.match(API_URL)?.[1]) return ['STAGING_DB_URL and STAGING_SUPABASE_URL are different projects']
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
