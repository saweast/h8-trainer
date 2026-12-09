#!/usr/bin/env node
// PostToolUse hook (Edit|Write|MultiEdit): runs oxlint on the edited script file. Lint errors come back
// to Claude (exit 2) so they are fixed right away; warnings stay quiet.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'

const input = JSON.parse((await readStdin()) || '{}')
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
const file = input.tool_input?.file_path
if (!file) process.exit(0)

const rel = relative(root, resolve(root, file)).split(sep).join('/')
const skipped = ['../', 'node_modules/', 'dist/', 'src/components/ui/']
if (!/\.(ts|tsx|js|mjs)$/.test(rel) || skipped.some((p) => rel.startsWith(p))) process.exit(0)

const oxlint = resolve(root, 'node_modules/.bin/oxlint')
if (!existsSync(oxlint) || !existsSync(resolve(root, rel))) process.exit(0)

try {
  execFileSync(oxlint, [rel], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
} catch (error) {
  process.stderr.write(`oxlint found errors in ${rel}:\n${error.stdout ?? ''}${error.stderr ?? ''}`)
  process.exit(2)
}

async function readStdin() {
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  return data
}
