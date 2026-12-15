// First job of .github/workflows/rollback.yml: picks the version to bring back and writes the summary the
// owner reads before approving: what disappears from h8-trainer.com and whether the older site can work with
// the database, which is never rolled back.
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { productionSiteProblems } from '../production-guard.mjs'
import { migrationChanges } from './plan.mjs'
import { databaseVersion, git, isAncestor, liveVersion, releases, VERSION_TAG } from './versions.mjs'

/**
 * @param {{
 *   wanted: string,
 *   released: { tag: string, sha: string }[],
 *   live: { sha: string } | null,
 *   ancestor?: (older: string, newer: string) => boolean,
 * }} input `released` is newest first
 */
export function chooseVersion({ wanted, released, live, ancestor = isAncestor }) {
  const names = released.slice(0, 5).map((r) => r.tag).join(', ') || 'none'
  if (wanted) {
    // Not repeated in the message: it is free text, and "::" in a log line can be a command.
    if (!VERSION_TAG.test(wanted)) throw new Error(`The version must look like v2026.12.14. Newest releases: ${names}`)
    const found = released.find((r) => r.tag === wanted)
    if (!found) throw new Error(`There is no release ${wanted} on main. Newest releases: ${names}`)
    return found
  }
  if (!live) throw new Error(`Could not read which version is live: write the version to bring back. Newest releases: ${names}`)
  // By commit, not by tag: two releases of the same commit are one version of the site.
  const previous = released.find((r) => r.sha !== live.sha && ancestor(r.sha, live.sha))
  if (!previous) throw new Error(`There is no release before the live version. Newest releases: ${names}`)
  return previous
}

/**
 * How many versions newer than the target the database has seen. A migration keeps only the version before
 * it working (supabase/CLAUDE.md), so one step back is safe and more are not promised.
 * @param {string} target
 * @param {string[]} shas released and live commits
 */
export function stepsBack(target, shas, ancestor = isAncestor) {
  return new Set(shas.filter((sha) => sha !== target && ancestor(target, sha))).size
}

/**
 * @param {{
 *   target: { tag: string, sha: string },
 *   live: { sha: string, at: string, tag?: string } | null,
 *   commits: { direction: 'back' | 'forward', list: string[] } | null,
 *   migrations: string[],
 *   steps: number,
 * }} plan
 */
export function summary({ target, live, commits, migrations, steps }) {
  const short = (s) => s.slice(0, 7)
  const lines = [`## Rollback to ${target.tag}`, '', `Commit \`${short(target.sha)}\`.`, '']
  lines.push(live ? `**Live now:** ${live.tag ? `${live.tag}, ` : ''}\`${short(live.sha)}\`, published ${live.at}` : '**Live now:** unknown', '')
  if (live?.sha === target.sha) lines.push('This version is already live: it is published again, nothing changes.', '')
  else if (commits) {
    lines.push(commits.direction === 'back' ? `### Disappears from the site (${commits.list.length})` : `### Comes to the site (${commits.list.length})`, '')
    lines.push(...(commits.list.length ? commits.list.slice(0, 50).map((c) => `- ${c}`) : ['- none']))
    if (commits.list.length > 50) lines.push(`- ...and ${commits.list.length - 50} more`)
    lines.push('')
  }
  lines.push('### Database', '', 'Not rolled back: its tables and the records of users stay as they are.', '')
  if (migrations.length) {
    lines.push(`Migrations newer than ${target.tag} stay applied:`, '', ...migrations.map((m) => `- \`${m}\``), '')
    lines.push(
      steps > 1
        ? `**Check before approving:** this is ${steps} versions back, and migrations promise to keep only one version back working.`
        : 'This is one version back, and migrations must keep that version working.',
    )
  } else {
    lines.push(`It has no migrations newer than ${target.tag}, so this version fits it.`)
  }
  lines.push('', '`main` is not changed: fix or revert the problem there before the next release, or it comes back.')
  lines.push('', 'To go ahead: Review deployments > production > Approve and deploy.')
  return lines.join('\n') + '\n'
}

async function main() {
  const problems = productionSiteProblems({ url: process.env.VITE_SUPABASE_URL, anonKey: process.env.VITE_SUPABASE_ANON_KEY })
  if (problems.length) throw new Error(problems.join('; '))

  const released = releases()
  const live = await liveVersion()
  const target = chooseVersion({ wanted: (process.env.VERSION ?? '').trim(), released, live })

  const subjects = (range) => git('log', '--no-merges', '--format=%s', range).split('\n').filter(Boolean)
  let commits = null
  if (live && isAncestor(target.sha, live.sha)) commits = { direction: 'back', list: subjects(`${target.sha}..${live.sha}`) }
  else if (live && isAncestor(live.sha, target.sha)) commits = { direction: 'forward', list: subjects(`${live.sha}..${target.sha}`) }

  const database = databaseVersion(live?.sha, released)
  const text = summary({
    target,
    live: live && { ...live, tag: released.find((r) => r.sha === live.sha)?.tag },
    commits,
    migrations: migrationChanges(git('diff', '--name-status', target.sha, database, '--', 'supabase/migrations')).added,
    steps: stepsBack(target.sha, [...released.map((r) => r.sha), ...(live ? [live.sha] : [])]),
  })
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${target.tag}\nsha=${target.sha}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`::error title=Rollback plan::${error.message.replaceAll('\n', ' ')}`)
    process.exit(1)
  })
}
