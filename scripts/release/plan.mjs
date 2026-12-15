// First job of .github/workflows/release.yml: picks the version tag and writes the summary the owner
// reads before approving: what changes on h8-trainer.com since the live version, which migrations will
// run on the production database, and whether this commit has passed staging. Needs no secrets.
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { api, databaseVersion, git, isAncestor, liveVersion, releases } from './versions.mjs'

const SEED = 'supabase/migrations/20261104000004_seed_exercises.sql'

/**
 * vYYYY.MM.DD by the Kyiv calendar, then -2, -3... for more releases on the same day.
 * @param {string[]} tags existing tags
 */
export function nextTag(tags, now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(now).replaceAll('-', '.')
  const base = `v${day}`
  if (!tags.includes(base)) return base
  let n = 2
  while (tags.includes(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/**
 * Splits `git diff --name-status` of supabase/migrations into what the release will run and what it
 * cannot: a changed migration is never run again on a database that already has it.
 * @param {string} nameStatus
 */
export function migrationChanges(nameStatus) {
  const added = []
  const changed = []
  for (const line of nameStatus.split('\n').filter(Boolean)) {
    const [status, path] = line.split('\t')
    const name = path.split('/').pop()
    if (status === 'A') added.push(name)
    // The catalog seed is regenerated on purpose; its delta migration carries the change.
    else if (path !== SEED) changed.push(name)
  }
  return { added, changed }
}

/**
 * @param {{
 *   tag: string, sha: string,
 *   live: { sha: string, at: string } | null,
 *   commits: string[] | null,
 *   migrations: { added: string[], changed: string[] } | null,
 *   staging: { state: 'success' | 'running' | 'failure' | 'missing', url?: string },
 * }} plan
 */
export function summary({ tag, sha, live, commits, migrations, staging }) {
  const short = (s) => s.slice(0, 7)
  const lines = [`## Release ${tag}`, '', `Commit \`${short(sha)}\` from main.`, '']
  const stagingText = {
    success: 'passed: this commit is on https://staging.h8-trainer.com',
    running: 'still running for this commit: wait for it before approving',
    failure: 'FAILED for this commit: check it before approving',
    missing: 'has not run for this commit: it was not checked on staging',
  }[staging.state]
  lines.push(`**Staging:** ${stagingText}${staging.url ? ` ([run](${staging.url}))` : ''}`)
  lines.push(live ? `**Live now:** \`${short(live.sha)}\`, published ${live.at}` : '**Live now:** unknown', '')

  if (live && live.sha === sha) lines.push('This commit is already live: the release changes nothing on the site.', '')
  if (commits) {
    lines.push(`### Changes (${commits.length})`, '')
    lines.push(...(commits.length ? commits.slice(0, 50).map((c) => `- ${c}`) : ['- none']))
    if (commits.length > 50) lines.push(`- ...and ${commits.length - 50} more`)
    lines.push('')
  }
  lines.push('### Database', '')
  if (!migrations) {
    lines.push('Could not compare with the live version: the migrations step lists what it applies.')
  } else if (migrations.added.length) {
    lines.push('New migrations, applied before the site:', '', ...migrations.added.map((m) => `- \`${m}\``), '')
    lines.push('**Back up first:** `npm run backup` on your computer (README, "Резервна копія").')
  } else {
    lines.push('No new migrations: the production database is not changed.')
  }
  if (migrations?.changed.length) {
    lines.push('', `**Changed after release, never run again:** ${migrations.changed.map((m) => `\`${m}\``).join(', ')}`)
  }
  lines.push('', 'To go ahead: Review deployments > production > Approve and deploy.')
  return lines.join('\n') + '\n'
}

async function main() {
  const sha = process.env.GITHUB_SHA || git('rev-parse', 'HEAD')
  const live = await liveVersion()
  // A live commit that is not in main's history (an old force push) leaves nothing to compare with.
  const known = Boolean(live) && isAncestor(live.sha, sha)
  const commits = known ? git('log', '--no-merges', '--format=%s', `${live.sha}..${sha}`).split('\n').filter(Boolean) : null
  // After a rollback the database is ahead of the live site: its migrations are not new.
  const database = known ? databaseVersion(live.sha, releases()) : null
  const migrations = database ? migrationChanges(git('diff', '--name-status', database, sha, '--', 'supabase/migrations')) : null

  const runs = (await api(`actions/workflows/staging.yml/runs?head_sha=${sha}&per_page=10`)).workflow_runs
  const ok = runs.find((r) => r.conclusion === 'success')
  const running = runs.find((r) => r.status !== 'completed')
  const staging = ok
    ? { state: 'success', url: ok.html_url }
    : running
      ? { state: 'running', url: running.html_url }
      : runs[0]
        ? { state: 'failure', url: runs[0].html_url }
        : { state: 'missing' }

  const tag = nextTag(git('tag', '--list', 'v*').split('\n').filter(Boolean))
  const text = summary({ tag, sha, live, commits, migrations, staging })
  console.log(text)
  if (staging.state !== 'success') console.log(`::warning title=Staging::Staging ${staging.state} for this commit`)
  if (migrations?.changed.length) console.log(`::warning title=Changed migrations::${migrations.changed.join(', ')}`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`::error title=Release plan::${error.message}`)
    process.exit(1)
  })
}
