// Which versions of h8-trainer.com exist and which one is live. Shared by the release and the rollback.
import { execFileSync } from 'node:child_process'

export const SITE = 'https://h8-trainer.com'
export const VERSION_TAG = /^v(\d{4})\.(\d{2})\.(\d{2})(?:-(\d+))?$/

export const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** True for the same commit too; false when a commit is not in the history. */
export function isAncestor(older, newer) {
  try {
    git('merge-base', '--is-ancestor', older, newer)
    return true
  } catch {
    return false
  }
}

/**
 * Version tags, newest first (v2026.12.14-10 is newer than v2026.12.14-2). Other tags are left out.
 * @param {string[]} tags
 */
export function newestFirst(tags) {
  const parts = (tag) => tag.match(VERSION_TAG).slice(1).map((n) => Number(n ?? 1))
  return tags
    .filter((tag) => VERSION_TAG.test(tag))
    .sort((a, b) => {
      const [x, y] = [parts(a), parts(b)]
      const i = x.findIndex((n, k) => n !== y[k])
      return i < 0 ? 0 : y[i] - x[i]
    })
}

/** Releases whose commit is on the checked-out main, newest first: a tag put elsewhere is not a release. */
export function releases() {
  const tags = git('tag', '--list', 'v*', '--merged', 'HEAD').split('\n').filter(Boolean)
  return newestFirst(tags).map((tag) => ({ tag, sha: git('rev-parse', `${tag}^{commit}`) }))
}

/** GET on this repository's GitHub API. */
export async function api(path) {
  const headers = { accept: 'application/vnd.github+json' }
  if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, { headers })
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status}`)
  return res.json()
}

/**
 * The version.json of the live site: { sha, at, run }. The release and the rollback write it into the build.
 * @returns {Promise<{ status: number, stamp: { sha: string, at: string, run: string } | null }>} status 0: no answer
 */
export async function siteStamp() {
  const res = await fetch(`${SITE}/version.json?t=${Date.now()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  const stamp = res?.ok ? await res.json().catch(() => null) : null
  return { status: res?.status ?? 0, stamp: /^[0-9a-f]{40}$/.test(stamp?.sha ?? '') ? stamp : null }
}

/**
 * The commit h8-trainer.com is built from. The site itself is asked, because GitHub's deployment list names
 * the commit of main a workflow ran on, which after a rollback is not the version that was published.
 * @returns {Promise<{ sha: string, at: string } | null>} null when unknown
 */
export async function liveVersion() {
  const { status, stamp } = await siteStamp()
  if (stamp) return { sha: stamp.sha, at: stamp.at }
  // Only a site published before version.json existed has none. No answer at all proves nothing.
  if (status !== 404) return null
  for (const d of await api('deployments?environment=github-pages&per_page=20')) {
    const [latest] = await api(`deployments/${d.id}/statuses?per_page=1`)
    if (latest?.state === 'success') return { sha: d.sha, at: d.created_at }
  }
  return null
}

/**
 * The newest commit whose migrations the production database has. Not always the live one: a rollback
 * brings back an older site and leaves the database as it is.
 * @param {string | undefined} liveSha
 * @param {{ sha: string }[]} released newest first
 */
export function databaseVersion(liveSha, released, ancestor = isAncestor) {
  const newest = released[0]?.sha
  if (!newest) return liveSha
  return liveSha && ancestor(newest, liveSha) ? liveSha : newest
}
