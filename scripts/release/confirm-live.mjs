// Last step of publishing h8-trainer.com (release.yml, rollback.yml): waits until the site serves the build
// of this run. Cloudflare accepting a version does not prove that the domain shows it: the domain may point
// somewhere else.
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SITE, siteStamp } from './versions.mjs'

// A changed DNS record of the domain may take 5 minutes to be seen everywhere.
const WAIT_MS = 12 * 60_000
const PAUSE_MS = 10_000

/**
 * @param {string} run id of the workflow run that made the build
 * @returns {Promise<{ sha: string } | null>} null when the site still serves another build at the end
 */
export async function waitForRun(run, { read = siteStamp, tries = WAIT_MS / PAUSE_MS, pauseMs = PAUSE_MS } = {}) {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    const stamp = await read()
    if (stamp?.run === run) return stamp
  }
  return null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stamp = await waitForRun(process.env.GITHUB_RUN_ID ?? '')
  if (stamp) {
    const text = `${SITE} now serves ${process.env.TAG} (\`${stamp.sha.slice(0, 7)}\`).`
    console.log(text)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
  } else {
    console.log(
      `::error title=The site did not change::Cloudflare accepted the build, but ${SITE}/version.json is not from this run. ` +
        'Check in Cloudflare that the domain belongs to the Worker h8-trainer (Workers & Pages > h8-trainer > Settings > Domains & Routes), then re-run this job.',
    )
    process.exit(1)
  }
}
