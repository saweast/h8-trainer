// Supabase pauses a Free project after a week with too little database activity, and the staging site
// stops working until someone restores it by hand. Once a day .github/workflows/staging-keep-awake.yml
// runs this: it signs in as a test person and reads a few tables, like the app does. Nothing is written.
// No npm packages, so the workflow needs no install. Prints counts only: the CI logs are public.
import { fileURLToPath } from 'node:url'
import { stagingSiteProblems } from '../staging-guard.mjs'

export const PERSON = 'andrii@demo.h8'
// One request each: Supabase says a few a day are usually enough.
export const TABLES = ['profiles', 'athletes', 'workouts', 'workout_exercises', 'exercises']

/**
 * @param {{ url: string, anonKey: string, password: string }} env
 * @returns {Promise<string[]>} "table: rows" for the log
 */
export async function keepAwake({ url, anonKey, password }) {
  const call = async (what, path, init = {}) => {
    const response = await fetch(`${url}${path}`, {
      ...init,
      headers: { apikey: anonKey, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null)
    if (response?.ok) return response
    // 540 is Supabase's own code for a paused project.
    if (!response || response.status === 540) {
      throw new Error(`${what}: no answer. If the staging project is paused, restore it in the Supabase dashboard`)
    }
    // The code only (invalid_credentials, 42501, ...): a message could repeat what was sent.
    const { error_code, code } = await response.json().catch(() => ({}))
    throw new Error(`${what}: HTTP ${response.status} ${error_code ?? code ?? ''}`.trim())
  }

  const signIn = await call(
    'sign in as a test person (if it was never created, run the "Staging data" workflow)',
    '/auth/v1/token?grant_type=password',
    { method: 'POST', body: JSON.stringify({ email: PERSON, password }) },
  )
  const { access_token } = await signIn.json()
  const headers = { authorization: `Bearer ${access_token}` }

  const counts = []
  for (const table of TABLES) {
    const rows = await (await call(`read ${table}`, `/rest/v1/${table}?select=id&limit=100`, { headers })).json()
    // RLS answers "nothing" instead of an error, and the test person has rows in every one of these.
    if (!rows.length) throw new Error(`read ${table}: no rows, run the "Staging data" workflow`)
    counts.push(`${table}: ${rows.length}`)
  }
  // Only this session: a tester signed in as the same person stays signed in.
  await call('sign out', '/auth/v1/logout?scope=local', { method: 'POST', headers })
  return counts
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = {
    url: process.env.VITE_SUPABASE_URL?.replace(/\/$/, ''),
    anonKey: process.env.VITE_SUPABASE_ANON_KEY,
    password: process.env.STAGING_TEST_PASSWORD,
  }
  const problems = [...stagingSiteProblems(env), ...(env.password ? [] : ['STAGING_TEST_PASSWORD is missing'])]
  try {
    if (problems.length) throw new Error(problems.join('; '))
    console.log(`Staging is awake. ${(await keepAwake(env)).join(', ')}.`)
  } catch (error) {
    console.log(`::error title=Staging keep awake::${error.message}`)
    process.exit(1)
  }
}
