// Last step of publishing h8-trainer.com (release.yml, rollback.yml): waits until the site serves the build
// of this run. GitHub Pages names a deployment after the commit the workflow ran on and has been seen to
// answer "success" to a second one for the same commit while it kept the old files:
// https://github.com/actions/deploy-pages/issues/383. A rollback right after a bad release is that case.
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SITE, siteStamp } from './versions.mjs'

// The CDN in front of Pages may keep an old answer for 10 minutes.
const WAIT_MS = 12 * 60_000
const PAUSE_MS = 10_000

/**
 * @param {string} run id of the workflow run that made the build
 * @returns {Promise<{ sha: string } | null>} null when the site still serves another build at the end
 */
export async function waitForRun(run, { read = siteStamp, tries = WAIT_MS / PAUSE_MS, pauseMs = PAUSE_MS } = {}) {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    const { stamp } = await read()
    if (stamp && stamp.run === run) return stamp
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
      `::error title=The site did not change::GitHub accepted the deployment, but ${SITE}/version.json is not from this run. ` +
        'GitHub sometimes ignores a second deployment of the same commit: merge any pull request into main, then run this workflow again.',
    )
    process.exit(1)
  }
}
