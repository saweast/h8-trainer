#!/usr/bin/env node
// Stop hook: when locale or guide files have uncommitted changes, checks that uk, en and ru still have
// the same keys before Claude finishes. Exit 2 sends the list back to Claude to fix.
// Manual run: node .claude/hooks/check-locales.mjs [localesDir] [guidesDir]  (always checks)
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const LANGS = ['uk', 'en', 'ru']
const PLURAL = /_(one|few|many|other)$/

const input = JSON.parse((await readStdin()) || '{}')
if (input.stop_hook_active) process.exit(0)

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
const manual = process.argv.length > 2
const localesDir = resolve(root, process.argv[2] ?? 'src/i18n/locales')
const guidesDir = resolve(root, process.argv[3] ?? 'src/data/exercise-guides')

if (!manual && !changed(['src/i18n/locales', 'src/data/exercise-guides'])) process.exit(0)

const problems = []
const locales = Object.fromEntries(LANGS.map((l) => [l, load(resolve(localesDir, `${l}.json`))]))
const guides = Object.fromEntries(LANGS.map((l) => [l, load(resolve(guidesDir, `${l}.json`))]))

if (LANGS.every((l) => locales[l])) {
  const keys = Object.fromEntries(LANGS.map((l) => [l, leaves(locales[l])]))
  diff('ru', keys.ru, 'uk', keys.uk)
  const plain = (set) => new Set([...set].map((k) => k.replace(PLURAL, '_*')))
  diff('en', plain(keys.en), 'uk', plain(keys.uk))
  const extra = [...keys.en].filter((k) => /_(few|many)$/.test(k))
  if (extra.length) problems.push(`en has _few/_many forms (English uses _one/_other only): ${list(extra)}`)
}
if (LANGS.every((l) => guides[l])) {
  for (const l of ['en', 'ru']) diff(`guides/${l}`, new Set(Object.keys(guides[l])), 'guides/uk', new Set(Object.keys(guides.uk)))
}

if (problems.length) {
  process.stderr.write(`Translations are out of sync:\n- ${problems.join('\n- ')}\n`)
  process.exit(2)
}

function load(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    problems.push(`${path}: ${error.message}`)
    return null
  }
}

/** "a.b.c" for every leaf string. */
function leaves(tree, prefix = '', out = new Set()) {
  for (const [key, value] of Object.entries(tree)) {
    if (value && typeof value === 'object') leaves(value, `${prefix}${key}.`, out)
    else out.add(prefix + key)
  }
  return out
}

function diff(name, keys, refName, ref) {
  const missing = [...ref].filter((k) => !keys.has(k))
  const extra = [...keys].filter((k) => !ref.has(k))
  if (missing.length) problems.push(`${name} is missing keys that ${refName} has: ${list(missing)}`)
  if (extra.length) problems.push(`${name} has keys that ${refName} lacks: ${list(extra)}`)
}

function list(keys) {
  return keys.length > 15 ? `${keys.slice(0, 15).join(', ')} … (+${keys.length - 15})` : keys.join(', ')
}

function changed(paths) {
  try {
    return execFileSync('git', ['status', '--porcelain', '--', ...paths], { cwd: root, encoding: 'utf8' }).trim() !== ''
  } catch {
    return false
  }
}

async function readStdin() {
  if (process.stdin.isTTY) return ''
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  return data
}
