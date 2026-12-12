// Puts the test people of the staging site back to their starting state: npm run staging:seed, normally
// from .github/workflows/staging-data.yml. Deletes the *@demo.h8 accounts with everything they made and
// creates them again with the history from scripts/demo/seed.mjs. Other accounts (your own Google one)
// keep their data.
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD } from '../demo/env.mjs'
import { CAST, clientOptions, createAuthUser, seed } from '../demo/seed.mjs'
import { stagingDatabaseProblems, stagingSiteProblems } from '../staging-guard.mjs'

const root = join(import.meta.dirname, '..', '..')
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * What is missing or unsafe in the values only this script needs.
 * @param {{ secretKey?: string, password?: string }} env
 * @returns {string[]}
 */
export function seedProblems({ secretKey, password }) {
  const problems = []
  if (!secretKey) problems.push('STAGING_SECRET_KEY is missing')
  else if (!secretKey.startsWith('sb_secret_')) problems.push('STAGING_SECRET_KEY must be the secret key (sb_secret_...)')
  if (!password) problems.push('STAGING_TEST_PASSWORD is missing')
  else if (password !== password.trim()) problems.push('STAGING_TEST_PASSWORD has a space or line break around it, remove it')
  // The site is public and so is this repository: the local demo password would let anyone in.
  else if (password === DEMO_PASSWORD) problems.push('STAGING_TEST_PASSWORD must not be the demo password from this repository')
  else if (password.length < 10) problems.push('STAGING_TEST_PASSWORD must have at least 10 characters')
  return problems
}

const id = (value) => {
  if (!UUID.test(value)) throw new Error('not a uuid')
  return `'${value}'`
}

/** SQL for what no app user may do: the trainer and admin rights, and clients linked without an invite. */
export function rolesSql({ trainerId, adminId, links }) {
  const rows = links.map((l) => `(${id(trainerId)}, ${id(l.athleteId)}, '${l.since.toISOString()}')`)
  return `do $$ begin
    update public.profiles set can_be_trainer = true, is_trainer = true where id = ${id(trainerId)};
    update public.profiles set is_admin = true where id = ${id(adminId)};
    insert into public.trainer_athletes (trainer_id, athlete_id, created_at) values ${rows.join(', ')};
  end $$`
}

/** Removes the test people the same way the app deletes an account, offline clients included. */
export function resetSql() {
  const emails = Object.values(CAST).map((p) => `'${p.email}'`)
  return `do $$ begin
    perform private.delete_account(u.id) from auth.users u where u.email in (${emails.join(', ')});
  end $$`
}

/** @param {{ url: string, anonKey: string, secretKey: string, password: string, dbUrl: string }} env */
export async function reseed({ url, anonKey, secretKey, password, dbUrl }) {
  // The secret key only manages accounts here: new Supabase projects give it no rights on the tables.
  const admin = createClient(url, secretKey, clientOptions)
  const sql = async (statement) => {
    try {
      await promisify(execFile)('npx', ['supabase', 'db', 'query', '--yes', `--remote=${dbUrl}`, statement], { cwd: root })
    } catch (error) {
      // Not error.message: it repeats the command line, database password included.
      const output = [error.stdout, error.stderr].filter(Boolean).join(' ') || String(error.code)
      throw new Error(`SQL failed: ${output.replaceAll(dbUrl, '<database>')}`)
    }
  }

  // Everything that can be wrong with the settings is checked before anything is deleted.
  const settings = await (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } })).json()
  if (!settings.external?.email) {
    throw new Error('turn on Supabase > Authentication > Sign In / Providers > Email: the test people sign in with a password')
  }
  const { error } = await admin.auth.admin.listUsers({ perPage: 1 })
  if (error) throw new Error(`STAGING_SECRET_KEY does not work for this project: ${error.message}`)

  await sql(resetSql())
  return seed({
    url,
    anonKey,
    password,
    createUser: (person) => createAuthUser(admin, person, password),
    grantRoles: (roles) => sql(rolesSql(roles)),
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = {
    url: process.env.VITE_SUPABASE_URL?.replace(/\/$/, ''),
    anonKey: process.env.VITE_SUPABASE_ANON_KEY,
    dbUrl: process.env.SUPABASE_DB_URL,
    secretKey: process.env.SUPABASE_SECRET_KEY,
    password: process.env.STAGING_TEST_PASSWORD,
  }
  const problems = [...stagingSiteProblems(env), ...stagingDatabaseProblems(env), ...seedProblems(env)]
  try {
    if (problems.length) throw new Error(problems.join('; '))
    await reseed(env)
    console.log(`Staging data is ready: ${Object.values(CAST).map((p) => p.name).join(', ')}.`)
  } catch (error) {
    console.log(`::error title=Staging data::${error.message.replaceAll('\n', ' ')}`)
    process.exit(1)
  }
}
