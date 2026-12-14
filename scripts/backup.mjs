// Copies the production database to this computer: npm run backup, before a release with migrations.
// Supabase Free makes no backups of its own. The files follow Supabase's backup and restore guide:
// roles.sql, schema.sql, data.sql, plus the migration history (README, "Резервна копія").
//
// The data holds every client's name, e-mail and workouts. It stays in ~/h8-backups, outside the
// repository, readable only by you, and must never be uploaded anywhere: this repository and its CI logs
// are public, so a backup is never made in GitHub.
//
// Needs Docker (the Supabase CLI runs pg_dump in a container) and `npx supabase login`; the CLI signs in
// to the database with a temporary role, so the database password is not needed.
// `npm run backup -- --local` copies the local Docker database instead, to rehearse.
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PRODUCTION_REF } from './staging-guard.mjs'

const local = process.argv.includes('--local')
const target = local ? [] : [`--remote=${PRODUCTION_REF}`]
const root = join(import.meta.dirname, '..')

/** 2026-12-14_1530 in local time: sorts by date and reads at a glance. */
function folderName(now = new Date(), suffix = '') {
  const p = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${suffix}`
}

function fail(message) {
  console.error(`\n${message}`)
  process.exit(1)
}

if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  fail('Docker is not running. Start Docker Desktop and run the command again.')
}

const dir = join(process.env.H8_BACKUP_DIR || join(homedir(), 'h8-backups'), folderName(new Date(), local ? '-local' : ''))
mkdirSync(dir, { recursive: true, mode: 0o700 })
console.log(`${local ? 'Local' : 'Production'} database → ${dir}\n`)

const parts = [
  ['roles.sql', ['--role-only']],
  ['schema.sql', []],
  // Supabase's guide skips these two: in a new project the storage service owns them and postgres may
  // not write to them, which stopped a test restore. We keep no vector buckets, so nothing is lost.
  ['data.sql', ['--data-only', '--use-copy', '-x', 'storage.buckets_vectors', '-x', 'storage.vector_indexes']],
  // Which migrations already ran: without it the next release would run every migration again on a
  // restored project and fail on the first table that already exists.
  ['history_schema.sql', ['--schema', 'supabase_migrations']],
  ['history_data.sql', ['--data-only', '--use-copy', '--schema', 'supabase_migrations']],
]
for (const [file, flags] of parts) {
  const path = join(dir, file)
  const { status } = spawnSync('npx', ['supabase', 'db', 'dump', ...target, ...flags, '--file', path], {
    cwd: root,
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  if (status !== 0) {
    fail(
      local
        ? `${file} failed. Is the local Supabase running (npm run demo:up)?`
        : `${file} failed. Signed in to the Supabase CLI? Run: npx supabase login`,
    )
  }
  chmodSync(path, 0o600)
  console.log(`  ${file}  ${(statSync(path).size / 1024).toFixed(0)} KB`)
}
console.log(`\nDone. Keep it on this computer and delete old copies you no longer need.`)
