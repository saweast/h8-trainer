// @vitest-environment node
/**
 * Runs every migration in an in-memory Postgres (PGlite) with a tiny Supabase auth stub, then
 * checks the security model as real users would hit it: role `authenticated` + JWT `sub`.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSeedSql, readCatalog } from '../../scripts/gen-exercise-seed.mjs'
import { TEMPLATE_EXAMPLES, exampleToSaveInputs } from '../../src/data/template-examples'

const here = import.meta.dirname
const migrationsDir = join(here, '..', 'migrations')

let db: PGlite

type Row = Record<string, unknown>

/** Runs `fn` as a signed-in user inside a transaction (committed on success). */
async function asUser<T>(userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated')
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
    return fn(tx)
  })
}

async function rows<T extends Row = Row>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) {
  return (await tx.query<T>(sql, params)).rows
}

async function createUser(name: string): Promise<{ userId: string; athleteId: string }> {
  const [user] = await rows<{ id: string }>(
    db,
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${name.toLowerCase()}@example.com`, JSON.stringify({ full_name: name, avatar_url: `https://img/${name}` })],
  )
  const [athlete] = await rows<{ id: string }>(db, `select id from public.athletes where user_id = $1`, [user.id])
  return { userId: user.id, athleteId: athlete.id }
}

let anna: { userId: string; athleteId: string } // athlete with account
let bohdan: { userId: string; athleteId: string } // unrelated athlete
let trainer: { userId: string; athleteId: string }
let offlineId: string // trainer's client without account
let packageId: string
let chargedWorkoutId: string
let benchId: string

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(here, 'supabase-stub.sql'), 'utf8'))
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  }
  anna = await createUser('Anna')
  bohdan = await createUser('Bohdan')
  trainer = await createUser('Olena')
  const [bench] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'barbell_bench_press'`)
  benchId = bench.id
}, 60_000)

describe('migrations', () => {
  it('seed file matches the exercise catalog', () => {
    const file = readdirSync(migrationsDir).find((f) => f.endsWith('_seed_exercises.sql'))!
    expect(readFileSync(join(migrationsDir, file), 'utf8')).toBe(buildSeedSql(readCatalog()))
  })

  it('seeds the global catalog', async () => {
    const [{ count }] = await rows<{ count: number }>(db, `select count(*)::int as count from public.exercises`)
    expect(count).toBe(readCatalog().length)
  })

  it('creates a profile and own athlete for every new user', async () => {
    const [profile] = await rows(db, `select display_name, avatar_url, is_trainer from public.profiles where id = $1`, [
      anna.userId,
    ])
    expect(profile).toEqual({ display_name: 'Anna', avatar_url: 'https://img/Anna', is_trainer: false })
    expect(anna.athleteId).toBeTruthy()
  })
})

describe('hardening', () => {
  it('keeps RLS helpers and trigger functions out of the public API schema', async () => {
    const exposed = await rows<{ proname: string }>(
      db,
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' order by p.proname`,
    )
    expect(exposed.map((r) => r.proname)).toEqual([
      'accept_link_request',
      'add_drop_set',
      'admin_actions_log',
      'admin_activity_series',
      'admin_announcement_audience',
      'admin_announcements',
      'admin_athlete_workouts',
      'admin_badges',
      'admin_block_user',
      'admin_content',
      'admin_custom_exercises',
      'admin_data_quality',
      'admin_decide_trainer_request',
      'admin_delete_announcement',
      'admin_delete_user',
      'admin_deletion_preview',
      'admin_exercise_stats',
      'admin_live_workouts',
      'admin_overview',
      'admin_retention_cohorts',
      'admin_save_announcement',
      'admin_set_can_be_trainer',
      'admin_trainer_clients',
      'admin_trainer_requests',
      'admin_trainers',
      'admin_unblock_user',
      'admin_user',
      'admin_users',
      'admin_workout',
      'admin_workouts_export',
      'cancel_trainer_request',
      'claim_invite',
      'close_stale_workouts',
      'copy_plan',
      'create_offline_client',
      'create_plan_from_templates',
      'decline_link_request',
      'delete_my_account',
      'deletion_preview',
      'dismiss_announcement',
      'end_streak_pause',
      'exercise_records',
      'finish_group_workout',
      'finish_workout',
      'get_achievements',
      'get_invite',
      'last_performance',
      'leaderboard',
      'mark_achievements_seen',
      'mark_announcements_seen',
      'merge_clients',
      'my_announcements',
      'my_link_requests',
      'next_plan_slot',
      'next_program_template',
      'planned_exercises',
      'request_client_link',
      'request_trainer',
      'restore_planned_exercises',
      'resume_workout',
      'save_plan',
      'save_program',
      'save_template',
      'start_group_workout',
      'start_streak_pause',
      'start_workout_from_plan',
      'start_workout_from_template',
      'streak_status',
      'touch_activity',
      'trainer_clients_overview',
      'trainer_feedback_feed',
    ])
  })

  it('lets only the owner edit template exercises', async () => {
    const templateId = await asUser(anna.userId, async (tx) => {
      const [t] = await rows<{ id: string }>(tx, `insert into public.templates (name) values ('День A') returning id`)
      await tx.query(`insert into public.template_exercises (template_id, exercise_id, position) values ($1, $2, 0)`, [
        t.id,
        benchId,
      ])
      return t.id
    })
    await expect(
      asUser(bohdan.userId, (tx) =>
        tx.query(`insert into public.template_exercises (template_id, exercise_id, position) values ($1, $2, 1)`, [
          templateId,
          benchId,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)
    const updated = await asUser(bohdan.userId, (tx) =>
      tx.query(`update public.template_exercises set target_sets = 9 where template_id = $1`, [templateId]),
    )
    expect(updated.affectedRows).toBe(0)
  })
})

describe('anonymous access', () => {
  it('cannot read any table', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        await tx.query('select * from public.exercises')
      }),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('athlete isolation', () => {
  it('lets an athlete log their own workout', async () => {
    const result = await asUser(anna.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id, title) values ($1, 'Груди') returning id`, [
        anna.athleteId,
      ])
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      await tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at)
         values ($1, 1, 80, 8, now()), ($1, 2, 85, 6, now()), ($1, 3, 90, 3, null)`,
        [we.id],
      )
      await tx.query(`update public.workouts set finished_at = now() where id = $1`, [w.id])
      return rows(tx, `select created_by from public.workouts where id = $1`, [w.id])
    })
    expect(result[0].created_by).toBe(anna.userId)
  })

  it('hides other athletes and their workouts', async () => {
    await asUser(bohdan.userId, async (tx) => {
      expect(await rows(tx, `select id from public.athletes`)).toEqual([{ id: bohdan.athleteId }])
      expect(await rows(tx, `select id from public.workouts where athlete_id = $1`, [anna.athleteId])).toEqual([])
      expect(await rows(tx, `select id from public.profiles where id = $1`, [anna.userId])).toEqual([])
    })
  })

  it("refuses to write into someone else's log", async () => {
    await expect(
      asUser(bohdan.userId, (tx) => tx.query(`insert into public.workouts (athlete_id) values ($1)`, [anna.athleteId])),
    ).rejects.toThrow(/row-level security/)
  })

  it('does not let users re-point their athlete row', async () => {
    await expect(
      asUser(anna.userId, (tx) => tx.query(`update public.athletes set user_id = null where id = $1`, [anna.athleteId])),
    ).rejects.toThrow(/permission denied/)
  })

  it('protects the global catalog and custom exercises', async () => {
    await asUser(anna.userId, async (tx) => {
      const updated = await tx.query(`update public.exercises set name = 'hacked' where slug = 'deadlift'`)
      expect(updated.affectedRows).toBe(0)
      await tx.query(
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Жим Hammer', 'chest', 'machine', $1)`,
        [anna.userId],
      )
    })
    await asUser(bohdan.userId, async (tx) => {
      expect(await rows(tx, `select id from public.exercises where name = 'Жим Hammer'`)).toEqual([])
    })
  })

  it('deletes an unused custom exercise and archives one still in use', async () => {
    // Rolled back at the end so the rest of the suite never sees these rows.
    await db.transaction(async (tx) => {
      const signIn = (userId: string) => tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
      await tx.exec('set local role authenticated')
      await signIn(anna.userId)
      const [unused] = await rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Тяга А', 'back', 'machine', $1) returning id`,
        [anna.userId],
      )
      const [used] = await rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Тяга Б', 'back', 'machine', $1) returning id`,
        [anna.userId],
      )
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id, title) values ($1, 'Спина') returning id`, [
        anna.athleteId,
      ])
      await tx.query(`insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0)`, [w.id, used.id])

      await signIn(bohdan.userId)
      expect((await tx.query(`delete from public.exercises where id = $1`, [unused.id])).affectedRows).toBe(0)
      expect((await tx.query(`update public.exercises set archived_at = now() where id = $1`, [used.id])).affectedRows).toBe(0)

      await signIn(anna.userId)
      expect((await tx.query(`delete from public.exercises where id = $1`, [unused.id])).affectedRows).toBe(1)
      await tx.exec('savepoint in_use')
      await expect(tx.query(`delete from public.exercises where id = $1`, [used.id])).rejects.toThrow(/foreign key/)
      await tx.exec('rollback to savepoint in_use')
      expect((await tx.query(`update public.exercises set archived_at = now() where id = $1`, [used.id])).affectedRows).toBe(1)
      const [archived] = await rows<{ archived_at: unknown }>(tx, `select archived_at from public.exercises where id = $1`, [used.id])
      expect(archived.archived_at).not.toBeNull()

      await tx.rollback()
    })
  })

  it('computes records and last performance', async () => {
    await asUser(anna.userId, async (tx) => {
      const [rec] = await rows(tx, `select * from public.exercise_records($1)`, [anna.athleteId])
      expect(rec).toMatchObject({ exercise_id: benchId, best_weight_kg: '85.00', best_reps: 8 })
      expect(Number(rec.best_e1rm_kg)).toBe(102) // max(80·(1+8/30)=101.3, 85·1.2=102)
      const last = await rows(tx, `select position, weight_kg, reps from public.last_performance($1, $2)`, [
        anna.athleteId,
        benchId,
      ])
      expect(last).toEqual([
        { position: 1, weight_kg: '80.00', reps: 8 },
        { position: 2, weight_kg: '85.00', reps: 6 },
      ])
    })
  })
})

describe('trainer flow', () => {
  it('only trainers can add offline clients', async () => {
    await expect(asUser(anna.userId, (tx) => tx.query(`select public.create_offline_client('X')`))).rejects.toThrow(
      /only trainers/,
    )
    // Becoming a trainer needs the admin's permission (granted here as the service role).
    await db.query(`update public.profiles set can_be_trainer = true where id = $1`, [trainer.userId])
    offlineId = await asUser(trainer.userId, async (tx) => {
      await tx.query(`update public.profiles set is_trainer = true where id = $1`, [trainer.userId])
      const [r] = await rows<{ id: string }>(tx, `select public.create_offline_client('Анна (офлайн)') as id`)
      return r.id
    })
    expect(offlineId).toBeTruthy()
  })

  it('sells a package and charges a workout to it', async () => {
    await asUser(trainer.userId, async (tx) => {
      const [m] = await rows<{ id: string }>(
        tx,
        `insert into public.memberships (athlete_id, kind, trainer_id, sessions_total, starts_on, ends_on)
         values ($1, 'trainer', $2, 12, current_date, current_date + 30) returning id`,
        [offlineId, trainer.userId],
      )
      packageId = m.id
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, membership_id, finished_at)
         values ($1, 'Ноги', $2, now()) returning id`,
        [offlineId, packageId],
      )
      chargedWorkoutId = w.id
      const [usage] = await rows(tx, `select sessions_used from public.membership_usage where id = $1`, [packageId])
      expect(usage.sessions_used).toBe(1)
    })
  })

  it('does not let athletes sell themselves trainer packages', async () => {
    await expect(
      asUser(anna.userId, (tx) =>
        tx.query(`insert into public.memberships (athlete_id, kind, trainer_id) values ($1, 'trainer', $2)`, [
          anna.athleteId,
          trainer.userId,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)
    // a gym membership for yourself is fine
    await asUser(anna.userId, (tx) =>
      tx.query(`insert into public.memberships (athlete_id, kind, ends_on) values ($1, 'gym', current_date + 25)`, [
        anna.athleteId,
      ]),
    )
  })

  it('keeps unlinked users out of trainer data', async () => {
    await asUser(bohdan.userId, async (tx) => {
      expect(await rows(tx, `select id from public.memberships where id = $1`, [packageId])).toEqual([])
      expect(await rows(tx, `select * from public.trainer_clients_overview()`)).toEqual([])
    })
  })

  it('only allows invites for own offline clients', async () => {
    await expect(
      asUser(anna.userId, (tx) => tx.query(`insert into public.invites (athlete_id) values (null)`)),
    ).rejects.toThrow(/row-level security/)
    await expect(
      asUser(trainer.userId, (tx) => tx.query(`insert into public.invites (athlete_id) values ($1)`, [anna.athleteId])),
    ).rejects.toThrow(/row-level security/)
  })

  it('moves offline history to the client who accepts the invite', async () => {
    const code = await asUser(trainer.userId, async (tx) => {
      const [i] = await rows<{ code: string }>(tx, `insert into public.invites (athlete_id) values ($1) returning code`, [
        offlineId,
      ])
      return i.code
    })

    await asUser(anna.userId, async (tx) => {
      const [preview] = await rows(tx, `select * from public.get_invite($1)`, [code])
      expect(preview).toMatchObject({ trainer_name: 'Olena', athlete_name: 'Анна (офлайн)', status: 'valid' })
      const [claimed] = await rows(tx, `select public.claim_invite($1) as athlete_id`, [code])
      expect(claimed.athlete_id).toBe(anna.athleteId)
    })

    await asUser(anna.userId, async (tx) => {
      const titles = (await rows<{ title: string }>(tx, `select title from public.workouts order by title`)).map((r) => r.title)
      expect(titles).toEqual(['Груди', 'Ноги'])
      const [pkg] = await rows(tx, `select athlete_id, sessions_used from public.membership_usage where id = $1`, [packageId])
      expect(pkg).toEqual({ athlete_id: anna.athleteId, sessions_used: 1 })
      // the trainer is now visible to the client
      expect(await rows(tx, `select display_name from public.profiles where id = $1`, [trainer.userId])).toEqual([
        { display_name: 'Olena' },
      ])
    })

    const [{ count }] = await rows<{ count: number }>(db, `select count(*)::int as count from public.athletes where id = $1`, [
      offlineId,
    ])
    expect(count).toBe(0)
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.claim_invite($1)`, [code]))).rejects.toThrow(
      /invalid or expired/,
    )
  })

  it('shows the client on the trainer dashboard with their last workout', async () => {
    await asUser(trainer.userId, async (tx) => {
      const overview = await rows(tx, `select athlete_id, display_name, has_account, last_workout_title from public.trainer_clients_overview()`)
      expect(overview).toEqual([
        { athlete_id: anna.athleteId, display_name: 'Anna', has_account: true, last_workout_title: 'Ноги' },
      ])
      // linked trainer sees the client's custom exercises
      expect(await rows(tx, `select name from public.exercises where name = 'Жим Hammer'`)).toEqual([{ name: 'Жим Hammer' }])
      // and the client's own gym membership, but trainers can still log for them
      expect((await rows(tx, `select kind from public.memberships where athlete_id = $1 order by kind`, [anna.athleteId])).length).toBe(2)
      await tx.query(`insert into public.workouts (athlete_id, title) values ($1, 'Спина')`, [anna.athleteId])
    })
  })

  it('stops the client from refunding a charged session', async () => {
    await expect(
      asUser(anna.userId, (tx) => tx.query(`update public.workouts set membership_id = null where id = $1`, [chargedWorkoutId])),
    ).rejects.toThrow(/package trainer/)
    await expect(
      asUser(anna.userId, (tx) => tx.query(`update public.workouts set finished_at = null where id = $1`, [chargedWorkoutId])),
    ).rejects.toThrow(/package trainer/)
    const deleted = await asUser(anna.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [chargedWorkoutId]))
    expect(deleted.affectedRows).toBe(0)
    // ...while the client can still edit the notes of that workout
    await asUser(anna.userId, (tx) => tx.query(`update public.workouts set notes = 'добре' where id = $1`, [chargedWorkoutId]))
  })

  it('lets the trainer move the charge and only to their own packages', async () => {
    await expect(
      asUser(anna.userId, async (tx) => {
        const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id) values ($1) returning id`, [anna.athleteId])
        await tx.query(`update public.workouts set membership_id = $1 where id = $2`, [packageId, w.id])
      }),
    ).rejects.toThrow(/own package/)
    await asUser(trainer.userId, (tx) =>
      tx.query(`update public.workouts set membership_id = null where id = $1`, [chargedWorkoutId]),
    )
  })

  it('lets either side remove the link, after which access is gone', async () => {
    await asUser(anna.userId, (tx) => tx.query(`delete from public.trainer_athletes where trainer_id = $1`, [trainer.userId]))
    await asUser(trainer.userId, async (tx) => {
      expect(await rows(tx, `select id from public.workouts where athlete_id = $1`, [anna.athleteId])).toEqual([])
      expect(await rows(tx, `select * from public.trainer_clients_overview()`)).toEqual([])
    })
  })
})

describe('templates and programs', () => {
  let squatId: string
  let templateA: string
  let templateB: string
  let programId: string

  beforeAll(async () => {
    const [squat] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`)
    squatId = squat.id
  })

  const items = (...list: Record<string, unknown>[]) => JSON.stringify(list)

  it('saves a template atomically and replaces its exercises', async () => {
    templateA = await asUser(anna.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, ' Груди A ', '', $1::jsonb) as id`, [
        items(
          { exercise_id: benchId, target_sets: 3, target_reps_min: 8, target_reps_max: 10, target_weight_kg: 60 },
          { exercise_id: squatId, target_sets: 2, target_reps_max: 5, target_weight_kg: 100 },
        ),
      ])
      return r.id
    })
    await asUser(anna.userId, async (tx) => {
      const [tpl] = await rows(tx, `select name, notes from public.templates where id = $1`, [templateA])
      expect(tpl).toEqual({ name: 'Груди A', notes: null })
      const list = await rows(tx, `select exercise_id, position from public.template_exercises where template_id = $1 order by position`, [
        templateA,
      ])
      expect(list).toEqual([
        { exercise_id: benchId, position: 0 },
        { exercise_id: squatId, position: 1 },
      ])
    })
  })

  it("refuses to overwrite someone else's template", async () => {
    await expect(
      asUser(bohdan.userId, (tx) => tx.query(`select public.save_template($1, 'x', null, '[]'::jsonb)`, [templateA])),
    ).rejects.toThrow(/row-level security|violates/)
  })

  it('starts a workout with sets prefilled from last time, else from targets', async () => {
    const workoutId = await asUser(anna.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [
        anna.athleteId,
        templateA,
      ])
      return r.id
    })
    await asUser(anna.userId, async (tx) => {
      const [w] = await rows(tx, `select title, template_id, finished_at from public.workouts where id = $1`, [workoutId])
      expect(w).toEqual({ title: 'Груди A', template_id: templateA, finished_at: null })
      const sets = await rows(
        tx,
        `select e.slug, s.position, s.weight_kg, s.reps, s.completed_at
         from public.sets s
         join public.workout_exercises we on we.id = s.workout_exercise_id
         join public.exercises e on e.id = we.exercise_id
         where we.workout_id = $1
         order by we.position, s.position`,
        [workoutId],
      )
      // bench: last time 80×8, 85×6 (90×3 was never completed) → third set repeats the last one
      // squat: never done → template targets
      expect(sets).toEqual([
        { slug: 'barbell_bench_press', position: 1, weight_kg: '80.00', reps: 8, completed_at: null },
        { slug: 'barbell_bench_press', position: 2, weight_kg: '85.00', reps: 6, completed_at: null },
        { slug: 'barbell_bench_press', position: 3, weight_kg: '85.00', reps: 6, completed_at: null },
        { slug: 'back_squat', position: 1, weight_kg: '100.00', reps: 5, completed_at: null },
        { slug: 'back_squat', position: 2, weight_kg: '100.00', reps: 5, completed_at: null },
      ])
      await tx.query(`delete from public.workouts where id = $1`, [workoutId])
    })
  })

  it('starts exact planned sets with warm-ups, ignoring last time', async () => {
    const plan = [
      { w: 20, r: 10, warmup: true },
      { w: 50, r: 5, warmup: true, note: 'повільно' },
      { w: 82.5, r: 8 },
      { w: 82.5, r: 8 },
      { w: 82.5, r: 8 },
    ]
    const tplId = await asUser(anna.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Хвиля', null, $1::jsonb) as id`, [
        items({ exercise_id: benchId, target_sets: 1, target_reps_max: 1, sets: plan }),
      ])
      return r.id
    })
    await asUser(anna.userId, async (tx) => {
      const [te] = await rows(tx, `select target_sets, sets from public.template_exercises where template_id = $1`, [tplId])
      expect(te).toEqual({ target_sets: 3, sets: plan })
      const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [
        anna.athleteId,
        tplId,
      ])
      const sets = await rows(
        tx,
        `select s.position, s.weight_kg, s.reps, s.is_warmup from public.sets s
         join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by s.position`,
        [w.id],
      )
      expect(sets).toEqual([
        { position: 1, weight_kg: '20.00', reps: 10, is_warmup: true },
        { position: 2, weight_kg: '50.00', reps: 5, is_warmup: true },
        { position: 3, weight_kg: '82.50', reps: 8, is_warmup: false },
        { position: 4, weight_kg: '82.50', reps: 8, is_warmup: false },
        { position: 5, weight_kg: '82.50', reps: 8, is_warmup: false },
      ])
      const [we] = await rows(tx, `select notes from public.workout_exercises where workout_id = $1`, [w.id])
      expect(we).toEqual({ notes: 'повільно' })
      await tx.query(`delete from public.workouts where id = $1`, [w.id])
    })
  })

  it('rejects malformed planned sets', async () => {
    for (const bad of [[], [{ w: 20 }], [{ w: 20, r: 0 }], [{ w: 2000, r: 5 }], [{ w: 20, r: 5.5 }], [{ w: '20', r: 5 }]]) {
      await expect(
        asUser(anna.userId, (tx) =>
          tx.query(`select public.save_template(null, 'x', null, $1::jsonb)`, [items({ exercise_id: benchId, sets: bad })]),
        ),
      ).rejects.toThrow(/template_exercises_sets_valid/)
    }
  })

  it('cycles through program days and tracks template usage', async () => {
    templateB = await asUser(anna.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Ноги B', null, $1::jsonb) as id`, [
        items({ exercise_id: squatId, target_sets: 3, target_reps_max: 5 }),
      ])
      return r.id
    })
    programId = await asUser(anna.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_program(null, 'Сила', $1::uuid[]) as id`, [
        [templateA, templateB],
      ])
      return r.id
    })

    const next = () =>
      asUser(anna.userId, async (tx) => {
        const [r] = await rows<{ id: string }>(tx, `select public.next_program_template($1, $2) as id`, [
          anna.athleteId,
          programId,
        ])
        return r.id
      })
    const doDay = (templateId: string) =>
      asUser(anna.userId, async (tx) => {
        const [r] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2, $3) as id`, [
          anna.athleteId,
          templateId,
          programId,
        ])
        await tx.query(`update public.workouts set finished_at = now() where id = $1`, [r.id])
      })

    expect(await next()).toBe(templateA)
    await doDay(templateA)
    expect(await next()).toBe(templateB)
    await doDay(templateB)
    expect(await next()).toBe(templateA)

    await asUser(anna.userId, async (tx) => {
      const usage = await rows(tx, `select template_id, times_used from public.template_usage where athlete_id = $1 order by times_used`, [
        anna.athleteId,
      ])
      expect(usage).toEqual(
        expect.arrayContaining([
          { template_id: templateA, times_used: 1 },
          { template_id: templateB, times_used: 1 },
        ]),
      )
    })
  })

  it('only lets owners build programs from their own templates', async () => {
    await expect(
      asUser(bohdan.userId, (tx) => tx.query(`select public.save_program(null, 'x', $1::uuid[])`, [[templateA]])),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('charging template workouts', () => {
  it('lets the package trainer start a charged workout from a template', async () => {
    const { clientId, pkgId, tplId } = await asUser(trainer.userId, async (tx) => {
      const [c] = await rows<{ id: string }>(tx, `select public.create_offline_client('Клієнт з пакетом') as id`)
      const [m] = await rows<{ id: string }>(
        tx,
        `insert into public.memberships (athlete_id, kind, trainer_id, sessions_total) values ($1, 'trainer', $2, 10) returning id`,
        [c.id, trainer.userId],
      )
      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Ноги тренера', null, $1::jsonb) as id`, [
        JSON.stringify([{ exercise_id: benchId, target_sets: 1, target_reps_max: 10, target_weight_kg: 50 }]),
      ])
      return { clientId: c.id, pkgId: m.id, tplId: tpl.id }
    })

    const workoutId = await asUser(trainer.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2, null, $3) as id`, [
        clientId,
        tplId,
        pkgId,
      ])
      await tx.query(`update public.workouts set finished_at = now() where id = $1`, [r.id])
      return r.id
    })

    await asUser(trainer.userId, async (tx) => {
      const [w] = await rows(tx, `select membership_id, created_by from public.workouts where id = $1`, [workoutId])
      expect(w).toEqual({ membership_id: pkgId, created_by: trainer.userId })
      const [u] = await rows(tx, `select sessions_used from public.membership_usage where id = $1`, [pkgId])
      expect(u.sessions_used).toBe(1)
    })

    // someone else's package can't be charged through the template RPC either
    await expect(
      asUser(anna.userId, (tx) =>
        tx.query(`select public.start_workout_from_template($1, $2, null, $3)`, [anna.athleteId, tplId, pkgId]),
      ),
    ).rejects.toThrow()
  })
})

describe('custom exercise guides', () => {
  it('lets the owner add a description and a YouTube link that linked users can read', async () => {
    const exerciseId = await asUser(trainer.userId, async (tx) => {
      const [e] = await rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id, description, video_url)
         values ('Тяга Hammer', 'back', 'machine', $1, 'Груди до подушки.', 'https://youtu.be/rT7DgCr-3pg') returning id`,
        [trainer.userId],
      )
      await tx.query(`update public.exercises set video_url = 'https://www.youtube.com/watch?v=rT7DgCr-3pg' where id = $1`, [e.id])
      return e.id
    })
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [
      trainer.userId,
      bohdan.athleteId,
    ])

    await asUser(bohdan.userId, async (tx) => {
      const [e] = await rows(tx, `select description, video_url from public.exercises where id = $1`, [exerciseId])
      expect(e).toEqual({ description: 'Груди до подушки.', video_url: 'https://www.youtube.com/watch?v=rT7DgCr-3pg' })
      const updated = await tx.query(`update public.exercises set description = 'hacked' where id = $1`, [exerciseId])
      expect(updated.affectedRows).toBe(0)
    })
  })

  it('accepts only YouTube links and keeps catalog exercises without them', async () => {
    await expect(
      asUser(trainer.userId, (tx) =>
        tx.query(
          `insert into public.exercises (name, muscle_group, equipment, owner_id, video_url)
           values ('Фішинг', 'back', 'machine', $1, 'https://example.com/watch?v=x')`,
          [trainer.userId],
        ),
      ),
    ).rejects.toThrow()
    await expect(
      asUser(trainer.userId, (tx) =>
        tx.query(
          `insert into public.exercises (name, muscle_group, equipment, owner_id, video_url)
           values ('Схоже', 'back', 'machine', $1, 'https://youtube.com.evil.io/x')`,
          [trainer.userId],
        ),
      ),
    ).rejects.toThrow()
    await expect(db.query(`update public.exercises set description = 'x' where slug = 'deadlift'`)).rejects.toThrow()
  })
})

describe('admin', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let coachClientId: string
  let coachWorkoutId: string

  beforeAll(async () => {
    admin = await createUser('Admin')
    coach = await createUser('Coach')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
  })

  it('does not let users make themselves trainers or admins', async () => {
    await expect(
      asUser(coach.userId, (tx) => tx.query(`update public.profiles set is_trainer = true where id = $1`, [coach.userId])),
    ).rejects.toThrow(/profiles_trainer_allowed/)
    await expect(
      asUser(coach.userId, (tx) =>
        tx.query(`update public.profiles set can_be_trainer = true where id = $1`, [coach.userId]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(coach.userId, (tx) => tx.query(`update public.profiles set is_admin = true where id = $1`, [coach.userId])),
    ).rejects.toThrow(/permission denied/)
  })

  it('keeps admin RPCs for admins only', async () => {
    for (const sql of [
      `select * from public.admin_users()`,
      `select public.admin_set_can_be_trainer('${coach.userId}', true)`,
      `select * from public.admin_trainer_clients('${coach.userId}')`,
      `select * from public.admin_athlete_workouts('${coach.athleteId}')`,
      `select public.admin_workout(gen_random_uuid())`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
  })

  it('lets the admin allow a user to become a trainer', async () => {
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_set_can_be_trainer($1, true)`, [coach.userId]))
    coachClientId = await asUser(coach.userId, async (tx) => {
      await tx.query(`update public.profiles set is_trainer = true where id = $1`, [coach.userId])
      const [r] = await rows<{ id: string }>(tx, `select public.create_offline_client('Клієнт Коуча') as id`)
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Ноги', now()) returning id`,
        [r.id],
      )
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      await tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 0, 60, 10, now())`,
        [we.id],
      )
      coachWorkoutId = w.id
      return r.id
    })
    expect(coachClientId).toBeTruthy()
  })

  it("shows the admin every user, a trainer's clients and their workouts", async () => {
    await asUser(admin.userId, async (tx) => {
      const users = await rows<{ id: string; can_be_trainer: boolean; is_trainer: boolean; clients_count: number }>(
        tx,
        `select id, can_be_trainer, is_trainer, clients_count from public.admin_users()`,
      )
      expect(users.map((u) => u.id)).toEqual(expect.arrayContaining([anna.userId, bohdan.userId, trainer.userId, coach.userId]))
      expect(users.find((u) => u.id === coach.userId)).toEqual({
        id: coach.userId,
        can_be_trainer: true,
        is_trainer: true,
        clients_count: 1,
      })

      const clients = await rows(
        tx,
        `select athlete_id, display_name, has_account, workouts_count from public.admin_trainer_clients($1)`,
        [coach.userId],
      )
      expect(clients).toEqual([
        { athlete_id: coachClientId, display_name: 'Клієнт Коуча', has_account: false, workouts_count: 1 },
      ])

      const workouts = await rows(tx, `select id, title, set_count from public.admin_athlete_workouts($1)`, [coachClientId])
      expect(workouts).toEqual([{ id: coachWorkoutId, title: 'Ноги', set_count: 1 }])

      const [{ w }] = await rows<{ w: { title: string; athlete_name: string; exercises: { slug: string; sets: unknown[] }[] } }>(
        tx,
        `select public.admin_workout($1) as w`,
        [coachWorkoutId],
      )
      expect(w.title).toBe('Ноги')
      expect(w.athlete_name).toBe('Клієнт Коуча')
      expect(w.exercises).toHaveLength(1)
      expect(w.exercises[0].slug).toBe('barbell_bench_press')
      expect(w.exercises[0].sets).toHaveLength(1)

      // Read-only: the admin gets no direct access to other people's data.
      expect(await rows(tx, `select id from public.workouts where id = $1`, [coachWorkoutId])).toEqual([])
    })
  })

  it('revoking the permission turns trainer mode off and cuts client access until granted again', async () => {
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_set_can_be_trainer($1, false)`, [coach.userId]))
    const [profile] = await rows(db, `select can_be_trainer, is_trainer from public.profiles where id = $1`, [coach.userId])
    expect(profile).toEqual({ can_be_trainer: false, is_trainer: false })

    await asUser(coach.userId, async (tx) => {
      expect(await rows(tx, `select id from public.workouts where athlete_id = $1`, [coachClientId])).toEqual([])
    })
    await expect(
      asUser(coach.userId, (tx) => tx.query(`select public.create_offline_client('Ще один')`)),
    ).rejects.toThrow(/only trainers/)

    await asUser(admin.userId, (tx) => tx.query(`select public.admin_set_can_be_trainer($1, true)`, [coach.userId]))
    await asUser(coach.userId, async (tx) => {
      expect(await rows(tx, `select id from public.workouts where athlete_id = $1`, [coachClientId])).toHaveLength(1)
    })
  })
})

describe('plans', () => {
  let client: { userId: string; athleteId: string }
  let stranger: { userId: string; athleteId: string }
  let squatId: string
  let templatePlan: string
  let clientPlan: string
  const makeIds = () => ({
    day1: crypto.randomUUID(),
    day2: crypto.randomUUID(),
    squatRow: crypto.randomUUID(),
    benchRow: crypto.randomUUID(),
    pressRow: crypto.randomUUID(),
  })
  const t = makeIds()
  const c = makeIds()
  const squatW1 = [{ w: 20, r: 10, warmup: true }, { w: 80, r: 8 }, { w: 80, r: 8 }, { w: 80, r: 8 }]
  const squatW2 = [{ w: 20, r: 10, warmup: true }, { w: 85, r: 6 }, { w: 85, r: 6 }, { w: 85, r: 6 }]

  const days = (ids: ReturnType<typeof makeIds>, opts: { squatW2?: unknown[]; dropBench?: boolean; swapDays?: boolean } = {}) => {
    const list = [
      {
        id: ids.day1,
        name: '1 тренування',
        rows: [
          {
            id: ids.squatRow,
            exercise_id: squatId,
            rest_s: 180,
            cells: [
              { week: 1, sets: squatW1 },
              { week: 2, sets: opts.squatW2 ?? squatW2 },
              { week: 9, sets: squatW2 }, // beyond the plan length → dropped
            ],
          },
          ...(opts.dropBench ? [] : [{ id: ids.benchRow, exercise_id: benchId, cells: [{ week: 1, sets: [{ w: 60, r: 8 }] }] }]),
        ],
      },
      { id: ids.day2, name: '2 тренування', rows: [{ id: ids.pressRow, exercise_id: benchId, cells: [] }] },
    ]
    return JSON.stringify(opts.swapDays ? list.reverse() : list)
  }

  const save = (user: string, planId: string | null, athleteId: string | null, json: string) =>
    asUser(user, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_plan($1, $2, ' Хвиля ', null, 3, $3::jsonb) as id`, [
        planId,
        athleteId,
        json,
      ])
      return r.id
    })

  beforeAll(async () => {
    const [squat] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`)
    squatId = squat.id
    client = await createUser('Planclient')
    stranger = await createUser('Stranger')
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [
      trainer.userId,
      client.athleteId,
    ])
  })

  it('saves a plan template that only linked users can read', async () => {
    templatePlan = await save(trainer.userId, null, null, days(t))
    await asUser(trainer.userId, async (tx) => {
      const [p] = await rows(tx, `select name, weeks, athlete_id from public.plans where id = $1`, [templatePlan])
      expect(p).toEqual({ name: 'Хвиля', weeks: 3, athlete_id: null })
      const cells = await rows(tx, `select week, sets from public.plan_cells where plan_row_id = $1 order by week`, [t.squatRow])
      expect(cells).toEqual([
        { week: 1, sets: squatW1 },
        { week: 2, sets: squatW2 },
      ])
    })
    await asUser(client.userId, async (tx) => {
      expect(await rows(tx, `select id from public.plans where id = $1`, [templatePlan])).toHaveLength(1)
      expect(await rows(tx, `select week from public.plan_cells where plan_row_id = $1`, [t.squatRow])).toHaveLength(2)
    })
    await asUser(stranger.userId, async (tx) => {
      expect(await rows(tx, `select id from public.plans where id = $1`, [templatePlan])).toEqual([])
      expect(await rows(tx, `select week from public.plan_cells where plan_row_id = $1`, [t.squatRow])).toEqual([])
    })
  })

  it('copies a template to a client and keeps one active plan per client', async () => {
    const first = await asUser(trainer.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.copy_plan($1, $2) as id`, [templatePlan, client.athleteId])
      return r.id
    })
    clientPlan = await save(trainer.userId, null, client.athleteId, days(c))
    await asUser(trainer.userId, async (tx) => {
      const plans = await rows(tx, `select id, archived_at is null as active, source_plan_id from public.plans where athlete_id = $1 order by created_at`, [
        client.athleteId,
      ])
      expect(plans).toEqual([
        { id: first, active: false, source_plan_id: templatePlan },
        { id: clientPlan, active: true, source_plan_id: null },
      ])
      const [{ count }] = await rows<{ count: number }>(
        tx,
        `select count(*)::int as count from public.plan_cells pc
         join public.plan_rows r on r.id = pc.plan_row_id join public.plan_days d on d.id = r.plan_day_id
         where d.plan_id = $1`,
        [first],
      )
      expect(count).toBe(3)
    })
  })

  it("refuses ids from another plan and someone else's plan", async () => {
    await expect(save(trainer.userId, null, client.athleteId, days(t))).rejects.toThrow(/another plan/)
    await expect(save(client.userId, clientPlan, client.athleteId, days(c))).rejects.toThrow(/row-level security/)
    await expect(save(stranger.userId, null, client.athleteId, days(makeIds()))).rejects.toThrow(/row-level security/)
    await asUser(client.userId, async (tx) => {
      const updated = await tx.query(`update public.plan_cells set sets = '[{"w":1,"r":1}]' where plan_row_id = $1`, [c.squatRow])
      expect(updated.affectedRows).toBe(0)
    })
    await expect(
      asUser(client.userId, (tx) => tx.query(`update public.plans set athlete_id = null where id = $1`, [clientPlan])),
    ).rejects.toThrow(/permission denied/)
    await asUser(stranger.userId, async (tx) => {
      expect(await rows(tx, `select id from public.plans where id = $1`, [clientPlan])).toEqual([])
    })
  })

  it('starts planned sets with warm-ups and moves on after the last finished slot', async () => {
    const next = () =>
      asUser(client.userId, async (tx) => rows(tx, `select week, plan_day_id from public.next_plan_slot($1)`, [clientPlan]))
    const run = (week: number, day: string) =>
      asUser(client.userId, async (tx) => {
        const [r] = await rows<{ id: string }>(tx, `select public.start_workout_from_plan($1, $2, $3) as id`, [clientPlan, week, day])
        await tx.query(
          `update public.sets set completed_at = now()
           where workout_exercise_id in (select id from public.workout_exercises where workout_id = $1)`,
          [r.id],
        )
        await tx.query(`update public.workouts set finished_at = now() where id = $1`, [r.id])
        return r.id
      })

    expect(await next()).toEqual([{ week: 1, plan_day_id: c.day1 }])
    const w1 = await run(1, c.day1)
    await asUser(client.userId, async (tx) => {
      const [w] = await rows(tx, `select title, plan_id, plan_day_id, plan_week from public.workouts where id = $1`, [w1])
      expect(w).toEqual({ title: '1 тренування', plan_id: clientPlan, plan_day_id: c.day1, plan_week: 1 })
      const sets = await rows(
        tx,
        `select we.plan_row_id, s.weight_kg, s.reps, s.is_warmup from public.sets s
         join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by we.position, s.position`,
        [w1],
      )
      expect(sets).toEqual([
        { plan_row_id: c.squatRow, weight_kg: '20.00', reps: 10, is_warmup: true },
        { plan_row_id: c.squatRow, weight_kg: '80.00', reps: 8, is_warmup: false },
        { plan_row_id: c.squatRow, weight_kg: '80.00', reps: 8, is_warmup: false },
        { plan_row_id: c.squatRow, weight_kg: '80.00', reps: 8, is_warmup: false },
        { plan_row_id: c.benchRow, weight_kg: '60.00', reps: 8, is_warmup: false },
      ])
    })
    expect(await next()).toEqual([{ week: 1, plan_day_id: c.day2 }])

    // day 2 of week 1 skipped: the plan still moves on
    await run(2, c.day1)
    expect(await next()).toEqual([{ week: 2, plan_day_id: c.day2 }])

    // an empty cell repeats last time
    const w3 = await run(2, c.day2)
    await asUser(client.userId, async (tx) => {
      const sets = await rows(
        tx,
        `select s.weight_kg, s.reps from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by s.position`,
        [w3],
      )
      expect(sets).toEqual([{ weight_kg: '60.00', reps: 8 }])
    })
    expect(await next()).toEqual([{ week: 3, plan_day_id: c.day1 }])

    await expect(
      asUser(client.userId, (tx) => tx.query(`select public.start_workout_from_plan($1, 4, $2)`, [clientPlan, c.day1])),
    ).rejects.toThrow(/week out of range/)
    await expect(
      asUser(stranger.userId, (tx) => tx.query(`select public.start_workout_from_plan($1, 1, $2)`, [clientPlan, c.day1])),
    ).rejects.toThrow(/plan not found/)
  })

  it('keeps done workouts linked when the plan is edited', async () => {
    await save(trainer.userId, clientPlan, client.athleteId, days(c, { squatW2: [{ w: 90, r: 5 }], swapDays: true, dropBench: true }))
    await asUser(trainer.userId, async (tx) => {
      const linked = await rows<{ plan_row_id: string | null; slug: string }>(
        tx,
        `select we.plan_row_id, e.slug from public.workout_exercises we
         join public.workouts w on w.id = we.workout_id join public.exercises e on e.id = we.exercise_id
         where w.plan_id = $1 and w.plan_week = 1 and w.plan_day_id = $2 order by we.position`,
        [clientPlan, c.day1],
      )
      expect(linked).toEqual([
        { plan_row_id: c.squatRow, slug: 'back_squat' },
        { plan_row_id: null, slug: 'barbell_bench_press' }, // the row was removed
      ])
      const days = await rows(tx, `select id, position from public.plan_days where plan_id = $1 order by position`, [clientPlan])
      expect(days).toEqual([
        { id: c.day2, position: 0 },
        { id: c.day1, position: 1 },
      ])
      const [cell] = await rows(tx, `select sets from public.plan_cells where plan_row_id = $1 and week = 2`, [c.squatRow])
      expect(cell).toEqual({ sets: [{ w: 90, r: 5 }] })
    })
  })

  it('builds a plan from templates', async () => {
    const tplId = await asUser(trainer.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Груди', null, $1::jsonb) as id`, [
        JSON.stringify([
          { exercise_id: benchId, target_sets: 2, target_reps_max: 10, target_weight_kg: 50 },
          { exercise_id: squatId, sets: squatW1 },
          { exercise_id: squatId, target_sets: 3, target_reps_max: 5 },
        ]),
      ])
      return r.id
    })
    await asUser(trainer.userId, async (tx) => {
      const [p] = await rows<{ id: string }>(tx, `select public.create_plan_from_templates(null, 'З шаблону', 2, $1::uuid[]) as id`, [
        [tplId],
      ])
      const cells = await rows(
        tx,
        `select r.position, pc.week, pc.sets from public.plan_cells pc
         join public.plan_rows r on r.id = pc.plan_row_id join public.plan_days d on d.id = r.plan_day_id
         where d.plan_id = $1 order by r.position, pc.week`,
        [p.id],
      )
      const benchSets = [{ w: 50, r: 10 }, { w: 50, r: 10 }]
      expect(cells).toEqual([
        { position: 0, week: 1, sets: benchSets },
        { position: 0, week: 2, sets: benchSets },
        { position: 1, week: 1, sets: squatW1 },
        { position: 1, week: 2, sets: squatW1 },
      ])
    })
  })
})

describe('client feedback', () => {
  let client: { userId: string; athleteId: string }
  let outsider: { userId: string; athleteId: string }
  let planId: string
  const dayId = crypto.randomUUID()
  const rowId = crypto.randomUUID()
  let workoutId: string
  let weId: string

  beforeAll(async () => {
    client = await createUser('Feedbackclient')
    outsider = await createUser('Outsider')
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, client.athleteId])
    planId = await asUser(trainer.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_plan(null, $1, 'Відгуки', null, 2, $2::jsonb) as id`, [
        client.athleteId,
        JSON.stringify([
          { id: dayId, name: 'День', rows: [{ id: rowId, exercise_id: benchId, cells: [{ week: 1, sets: [{ w: 60, r: 8 }] }] }] },
        ]),
      ])
      return r.id
    })
    workoutId = await asUser(client.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.start_workout_from_plan($1, 1, $2) as id`, [planId, dayId])
      return r.id
    })
    const [we] = await rows<{ id: string }>(db, `select id from public.workout_exercises where workout_id = $1`, [workoutId])
    weId = we.id
  })

  it('stamps exercise feedback on the server', async () => {
    await asUser(client.userId, async (tx) => {
      await tx.query(`update public.workout_exercises set difficulty = 3, athlete_feedback = 'важко на 3-му' where id = $1`, [weId])
      const [we] = await rows<{ feedback_by: string; stamped: boolean }>(
        tx,
        `select feedback_by, feedback_at is not null as stamped from public.workout_exercises where id = $1`,
        [weId],
      )
      expect(we).toEqual({ feedback_by: client.userId, stamped: true })
    })
    await expect(
      asUser(client.userId, (tx) => tx.query(`update public.workout_exercises set feedback_at = now() - interval '1 year' where id = $1`, [weId])),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(client.userId, (tx) => tx.query(`update public.workout_exercises set difficulty = 5 where id = $1`, [weId])),
    ).rejects.toThrow(/check/)
  })

  it('lets the client and trainer discuss a plan cell, nobody else', async () => {
    await asUser(client.userId, (tx) =>
      tx.query(`insert into public.plan_comments (plan_id, plan_row_id, week, body) values ($1, $2, 1, 'болить плече')`, [planId, rowId]),
    )
    await asUser(trainer.userId, (tx) =>
      tx.query(`insert into public.plan_comments (plan_id, plan_row_id, week, body) values ($1, $2, 1, 'заміню на гантелі')`, [planId, rowId]),
    )
    await asUser(client.userId, async (tx) => {
      const list = await rows(tx, `select body from public.plan_comments where plan_id = $1 order by created_at`, [planId])
      expect(list).toEqual([{ body: 'болить плече' }, { body: 'заміню на гантелі' }])
    })
    await expect(
      asUser(outsider.userId, (tx) => tx.query(`insert into public.plan_comments (plan_id, body) values ($1, 'x')`, [planId])),
    ).rejects.toThrow(/row-level security/)
    await asUser(outsider.userId, async (tx) => {
      expect(await rows(tx, `select id from public.plan_comments where plan_id = $1`, [planId])).toEqual([])
    })
    // a row from another plan can't be attached
    await expect(
      asUser(client.userId, (tx) =>
        tx.query(`insert into public.plan_comments (plan_id, plan_row_id, body) values ($1, gen_random_uuid(), 'x')`, [planId]),
      ),
    ).rejects.toThrow()
  })

  it("shows the trainer their clients' feedback, not their own or anyone else's", async () => {
    await asUser(client.userId, (tx) =>
      tx.query(`insert into public.workout_comments (workout_id, author_id, body) values ($1, $2, 'дякую')`, [workoutId, client.userId]),
    )
    await asUser(trainer.userId, async (tx) => {
      const feed = await rows<{ kind: string; athlete_name: string; body: string; difficulty: number | null; plan_row_id: string | null }>(
        tx,
        `select kind, athlete_name, body, difficulty, plan_row_id from public.trainer_feedback_feed() where athlete_id = $1`,
        [client.athleteId],
      )
      expect(feed).toEqual([
        { kind: 'workout', athlete_name: 'Feedbackclient', body: 'дякую', difficulty: null, plan_row_id: null },
        { kind: 'plan', athlete_name: 'Feedbackclient', body: 'болить плече', difficulty: null, plan_row_id: rowId },
        { kind: 'exercise', athlete_name: 'Feedbackclient', body: 'важко на 3-му', difficulty: 3, plan_row_id: rowId },
      ])
      await tx.query(`update public.profiles set feedback_seen_at = now() where id = $1`, [trainer.userId])
    })
    await asUser(outsider.userId, async (tx) => {
      expect(await rows(tx, `select * from public.trainer_feedback_feed()`)).toEqual([])
    })
  })
})

describe('finishing a live session', () => {
  let client: { userId: string; athleteId: string }

  /** Trainer starts a workout for the client with one exercise: sets [done?, …]. */
  async function liveSession(done: boolean[], { by = trainer.userId } = {}) {
    return asUser(by, async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id) values ($1) returning id`, [
        client.athleteId,
      ])
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      for (const [i, d] of done.entries()) {
        await tx.query(
          `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, $2, 60, 8, $3)`,
          [we.id, i + 1, d ? new Date().toISOString() : null],
        )
      }
      return w.id
    })
  }

  const setCount = async (workoutId: string) => {
    const [r] = await rows<{ done: number; pending: number }>(
      db,
      `select count(*) filter (where s.completed_at is not null)::int as done, count(*) filter (where s.completed_at is null)::int as pending
       from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id where we.workout_id = $1`,
      [workoutId],
    )
    return r
  }

  beforeAll(async () => {
    client = await createUser('Liveclient')
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, client.athleteId])
  })

  it('keeps every set the server has as done, whoever finishes', async () => {
    const id = await liveSession([true, true, true, false])
    // The client finishes from a screen that only saw the first set done: nothing of the trainer's is lost.
    const [res] = await asUser(client.userId, (tx) => rows(tx, `select * from public.finish_workout($1, 'Груди')`, [id]))
    expect(res.completed_sets).toBe(3)
    expect(await setCount(id)).toEqual({ done: 3, pending: 0 })
    // The trainer's finish afterwards is a no-op that reports the same result.
    const [again] = await asUser(trainer.userId, (tx) => rows(tx, `select * from public.finish_workout($1, 'Інше')`, [id]))
    expect(again).toEqual(res)
    const [w] = await rows(db, `select title from public.workouts where id = $1`, [id])
    expect(w.title).toBe('Груди')
  })

  it('refuses to finish a workout with nothing done, or someone else’s', async () => {
    const id = await liveSession([false])
    await expect(asUser(trainer.userId, (tx) => tx.query(`select public.finish_workout($1)`, [id]))).rejects.toThrow(/no completed sets/)
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.finish_workout($1)`, [id]))).rejects.toThrow(/not found/)
  })

  it('does not let the client discard the session their trainer is recording', async () => {
    const id = await liveSession([true])
    const deleted = await asUser(client.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [id]))
    expect(deleted.affectedRows).toBe(0)
    // ...but the one who started it can, and a finished one follows the usual rules
    const own = await liveSession([false], { by: client.userId })
    const ownDeleted = await asUser(client.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [own]))
    expect(ownDeleted.affectedRows).toBe(1)
    await asUser(trainer.userId, (tx) => tx.query(`select public.finish_workout($1)`, [id]))
    const finishedDeleted = await asUser(client.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [id]))
    expect(finishedDeleted.affectedRows).toBe(1)
  })

  it('tracks activity and auto-finishes sessions idle for 30 minutes', async () => {
    const idle = await liveSession([true, false])
    const empty = await liveSession([false])
    const active = await liveSession([true])
    await db.query(`update public.workouts set started_at = now() - interval '2 hours', last_activity_at = now() - interval '40 minutes' where id = any($1)`, [
      [idle, empty],
    ])
    // A change to a set counts as activity.
    const [{ before }] = await rows<{ before: string }>(db, `select last_activity_at as before from public.workouts where id = $1`, [idle])
    expect(new Date(before).getTime()).toBeLessThan(Date.now() - 30 * 60_000)

    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.close_stale_workouts($1)`, [client.athleteId]))).rejects.toThrow(
      /not found/,
    )
    const [{ n }] = await asUser(client.userId, (tx) => rows<{ n: number }>(tx, `select public.close_stale_workouts($1) as n`, [client.athleteId]))
    expect(n).toBe(2)

    const [w] = await rows<{ finished_at: string; last_activity_at: string }>(
      db,
      `select finished_at, last_activity_at from public.workouts where id = $1`,
      [idle],
    )
    expect(w.finished_at).toEqual(w.last_activity_at)
    expect(await setCount(idle)).toEqual({ done: 1, pending: 0 })
    expect(await rows(db, `select id from public.workouts where id = $1`, [empty])).toEqual([])
    expect(await rows(db, `select finished_at from public.workouts where id = $1`, [active])).toEqual([{ finished_at: null }])
  })

  it('bumps last activity when sets change', async () => {
    const id = await liveSession([false])
    await db.query(`update public.workouts set last_activity_at = now() - interval '1 hour' where id = $1`, [id])
    await asUser(trainer.userId, (tx) =>
      tx.query(
        `update public.sets s set completed_at = now() from public.workout_exercises we
         where we.id = s.workout_exercise_id and we.workout_id = $1`,
        [id],
      ),
    )
    const [w] = await rows<{ fresh: boolean }>(db, `select last_activity_at > now() - interval '1 minute' as fresh from public.workouts where id = $1`, [id])
    expect(w.fresh).toBe(true)
  })
})

describe('merging clients', () => {
  let marko: { userId: string; athleteId: string } // client with an account, linked to the trainer

  const asTrainer = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(trainer.userId, fn)
  const one = async <T extends Row>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) => (await rows<T>(tx, sql, params))[0]
  const newOffline = (name: string) => asTrainer(async (tx) => (await one<{ id: string }>(tx, `select public.create_offline_client($1) as id`, [name])).id)
  const athleteExists = async (id: string) => (await rows(db, `select id from public.athletes where id = $1`, [id])).length > 0

  beforeAll(async () => {
    marko = await createUser('Marko')
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, marko.athleteId])
  })

  it("merges an offline client into the same person's account with everything they had", async () => {
    const offline = await newOffline('Марко (офлайн)')
    const pkg = await asTrainer(async (tx) => {
      const m = await one<{ id: string }>(
        tx,
        `insert into public.memberships (athlete_id, kind, trainer_id, sessions_total) values ($1, 'trainer', $2, 10) returning id`,
        [offline, trainer.userId],
      )
      await tx.query(`insert into public.workouts (athlete_id, title, membership_id, finished_at) values ($1, 'Офлайн', $2, now())`, [offline, m.id])
      await tx.query(`insert into public.body_measurements (athlete_id, weight_kg) values ($1, 82)`, [offline])
      await tx.query(
        `insert into public.athlete_exercise_settings (athlete_id, exercise_id, setup_notes, drop_pct) values ($1, $2, 'Сидіння 3', 25)`,
        [offline, benchId],
      )
      await tx.query(`insert into public.plans (athlete_id, name) values ($1, 'План офлайн')`, [offline])
      await tx.query(`insert into public.plans (athlete_id, name) values ($1, 'План акаунта')`, [marko.athleteId])
      await tx.query(`insert into public.invites (athlete_id) values ($1)`, [offline])
      return m.id
    })

    const merged = await asTrainer((tx) => one(tx, `select public.merge_clients($1, $2) as id`, [offline, marko.athleteId]))
    expect(merged.id).toBe(marko.athleteId)
    expect(await athleteExists(offline)).toBe(false)

    await asUser(marko.userId, async (tx) => {
      expect(await rows(tx, `select title from public.workouts`)).toEqual([{ title: 'Офлайн' }])
      expect(await one(tx, `select athlete_id, sessions_used from public.membership_usage where id = $1`, [pkg])).toEqual({
        athlete_id: marko.athleteId,
        sessions_used: 1,
      })
      expect(await rows(tx, `select weight_kg::float as kg from public.body_measurements`)).toEqual([{ kg: 82 }])
      expect(await rows(tx, `select setup_notes, drop_pct from public.athlete_exercise_settings`)).toEqual([
        { setup_notes: 'Сидіння 3', drop_pct: 25 },
      ])
      // both plans are kept; the account's stays the active one
      expect(await rows(tx, `select name, archived_at is null as active from public.plans where athlete_id is not null order by name`)).toEqual([
        { name: 'План акаунта', active: true },
        { name: 'План офлайн', active: false },
      ])
    })
    // the offline client's open invite is gone instead of turning into a plain invite
    expect(await rows(db, `select code from public.invites where trainer_id = $1 and used_at is null and athlete_id is null`, [trainer.userId])).toEqual([])
    await asTrainer(async (tx) => {
      const names = (await rows<{ display_name: string }>(tx, `select display_name from public.trainer_clients_overview()`)).map((r) => r.display_name)
      expect(names.filter((n) => n.startsWith('Марко'))).toEqual([])
      expect(names).toContain('Marko')
    })
  })

  it('merges two offline clients', async () => {
    const a = await newOffline('Ліна')
    const b = await newOffline('Ліна К.')
    await asTrainer((tx) => tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Спина', now())`, [a]))
    await asTrainer((tx) => tx.query(`select public.merge_clients($1, $2)`, [a, b]))
    expect(await athleteExists(a)).toBe(false)
    expect(await rows(db, `select title from public.workouts where athlete_id = $1`, [b])).toEqual([{ title: 'Спина' }])
  })

  it("refuses to merge an account away, someone else's client, or a client into itself", async () => {
    const offline = await newOffline('Тест')
    const stranger = await createUser('Stranger') // not the trainer's client
    await expect(asTrainer((tx) => tx.query(`select public.merge_clients($1, $2)`, [marko.athleteId, offline]))).rejects.toThrow(
      /without an account/,
    )
    await expect(asTrainer((tx) => tx.query(`select public.merge_clients($1, $2)`, [offline, stranger.athleteId]))).rejects.toThrow(
      /client not found/,
    )
    await expect(asUser(stranger.userId, (tx) => tx.query(`select public.merge_clients($1, $2)`, [offline, stranger.athleteId]))).rejects.toThrow(
      /client not found/,
    )
    await expect(asTrainer((tx) => tx.query(`select public.merge_clients($1, $1)`, [offline]))).rejects.toThrow(/into itself/)
    expect(await athleteExists(offline)).toBe(true)
  })

  it('asks the owner of an email before moving the history, even before they sign up', async () => {
    const offline = await newOffline('Іра (офлайн)')
    await asTrainer((tx) => tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Ноги', now())`, [offline]))
    const requestId = await asTrainer(async (tx) => (await one<{ id: string }>(tx, `select public.request_client_link($1, ' Ira@Example.com ') as id`, [offline])).id)
    expect(await asTrainer((tx) => rows(tx, `select email from public.client_link_requests`))).toEqual([{ email: 'ira@example.com' }])

    const ira = await createUser('Ira')
    expect(await asUser(bohdan.userId, (tx) => rows(tx, `select * from public.my_link_requests()`))).toEqual([])
    expect(await asUser(ira.userId, (tx) => rows(tx, `select id, trainer_name, athlete_name, workouts_count from public.my_link_requests()`))).toEqual([
      { id: requestId, trainer_name: 'Olena', athlete_name: 'Іра (офлайн)', workouts_count: 1 },
    ])
    // the request alone gives the trainer nothing
    expect(await asTrainer((tx) => rows(tx, `select id from public.athletes where id = $1`, [ira.athleteId]))).toEqual([])
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.accept_link_request($1)`, [requestId]))).rejects.toThrow(/not found/)

    const accepted = await asUser(ira.userId, (tx) => one(tx, `select public.accept_link_request($1) as id`, [requestId]))
    expect(accepted.id).toBe(ira.athleteId)
    expect(await athleteExists(offline)).toBe(false)
    expect(await asUser(ira.userId, (tx) => rows(tx, `select title from public.workouts`))).toEqual([{ title: 'Ноги' }])
    await asTrainer(async (tx) => {
      expect(await rows(tx, `select title from public.workouts where athlete_id = $1`, [ira.athleteId])).toEqual([{ title: 'Ноги' }])
      expect(await rows(tx, `select id from public.client_link_requests where id = $1`, [requestId])).toEqual([])
    })
  })

  it('lets the invitee decline and the trainer cancel, and checks who and what can be requested', async () => {
    const offline = await newOffline('Богдан (офлайн)')
    await expect(asTrainer((tx) => tx.query(`select public.request_client_link($1, 'nope')`, [offline]))).rejects.toThrow(/invalid email/)
    await expect(asTrainer((tx) => tx.query(`select public.request_client_link($1, 'olena@example.com')`, [offline]))).rejects.toThrow(/yourself/)
    await expect(asTrainer((tx) => tx.query(`select public.request_client_link($1, 'x@example.com')`, [marko.athleteId]))).rejects.toThrow(/without an account/)
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.request_client_link($1, 'x@example.com')`, [offline]))).rejects.toThrow(/without an account/)
    await expect(asTrainer((tx) => tx.query(`insert into public.client_link_requests (trainer_id, athlete_id, email) values ($1, $2, 'a@b.co')`, [trainer.userId, offline]))).rejects.toThrow(/permission denied/)

    const id = await asTrainer(async (tx) => (await one<{ id: string }>(tx, `select public.request_client_link($1, 'bohdan@example.com') as id`, [offline])).id)
    // an unconfirmed sign-in email doesn't match
    await db.query(`update auth.users set email_confirmed_at = null where id = $1`, [bohdan.userId])
    expect(await asUser(bohdan.userId, (tx) => rows(tx, `select * from public.my_link_requests()`))).toEqual([])
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.accept_link_request($1)`, [id]))).rejects.toThrow(/not found/)
    await db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [bohdan.userId])

    await asUser(bohdan.userId, (tx) => tx.query(`select public.decline_link_request($1)`, [id]))
    expect(await asTrainer((tx) => rows(tx, `select id from public.client_link_requests where athlete_id = $1`, [offline]))).toEqual([])
    expect(await athleteExists(offline)).toBe(true)

    // sending again, then the trainer cancels
    await asTrainer((tx) => tx.query(`select public.request_client_link($1, 'bohdan@example.com')`, [offline]))
    await asTrainer((tx) => tx.query(`delete from public.client_link_requests where athlete_id = $1`, [offline]))
    expect(await asUser(bohdan.userId, (tx) => rows(tx, `select * from public.my_link_requests()`))).toEqual([])
  })

  it("keeps the offline client's plan when an invite is accepted", async () => {
    const offline = await newOffline('Олег (офлайн)')
    const code = await asTrainer(async (tx) => {
      await tx.query(`insert into public.plans (athlete_id, name) values ($1, 'План Олега')`, [offline])
      return (await one<{ code: string }>(tx, `insert into public.invites (athlete_id) values ($1) returning code`, [offline])).code
    })
    const oleh = await createUser('Oleh')
    await asUser(oleh.userId, (tx) => tx.query(`select public.claim_invite($1)`, [code]))
    expect(await asUser(oleh.userId, (tx) => rows(tx, `select name, archived_at is null as active from public.plans where athlete_id is not null`))).toEqual([
      { name: 'План Олега', active: true },
    ])
    expect(await rows(db, `select used_by from public.invites where code = $1`, [code])).toEqual([{ used_by: oleh.userId }])
  })
})

describe('client notes', () => {
  const asTrainer = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(trainer.userId, fn)
  let client: { userId: string; athleteId: string }
  let coach2: { userId: string; athleteId: string } // another trainer of the same client

  beforeAll(async () => {
    client = await createUser('Notes')
    coach2 = await createUser('Coach2')
    await db.query(`update public.profiles set can_be_trainer = true where id in ($1, $2)`, [trainer.userId, coach2.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $3), ($2, $3)`, [
      trainer.userId,
      coach2.userId,
      client.athleteId,
    ])
  })

  it("keeps the trainer's notes private to that trainer", async () => {
    await asTrainer(async (tx) => {
      await tx.query(`insert into public.client_notes (athlete_id, body) values ($1, 'Хоче схуднути до літа')`, [client.athleteId])
      await tx.query(`insert into public.client_notes (athlete_id, kind, exercise_id, body) values ($1, 'avoid', $2, 'Плече')`, [
        client.athleteId,
        benchId,
      ])
      await tx.query(`insert into public.client_notes (athlete_id, kind, muscle_group) values ($1, 'prefer', 'glutes')`, [client.athleteId])
    })
    expect(await asTrainer((tx) => rows(tx, `select kind from public.client_notes where athlete_id = $1 order by kind`, [client.athleteId]))).toEqual([
      { kind: 'avoid' },
      { kind: 'note' },
      { kind: 'prefer' },
    ])
    expect(await asUser(client.userId, (tx) => rows(tx, `select id from public.client_notes`))).toEqual([])
    expect(await asUser(coach2.userId, (tx) => rows(tx, `select id from public.client_notes`))).toEqual([])
    // another trainer can't change or remove them either
    await asUser(coach2.userId, (tx) => tx.query(`update public.client_notes set body = 'x'`))
    await asUser(coach2.userId, (tx) => tx.query(`delete from public.client_notes`))
    expect(await asTrainer((tx) => rows(tx, `select id from public.client_notes where athlete_id = $1`, [client.athleteId]))).toHaveLength(3)
  })

  it('only takes notes about own clients, signed as yourself, and well-formed', async () => {
    const stranger = await createUser('NotesStranger')
    await expect(asUser(client.userId, (tx) => tx.query(`insert into public.client_notes (athlete_id, body) values ($1, 'x')`, [client.athleteId]))).rejects.toThrow(
      /row-level security/,
    )
    await expect(asTrainer((tx) => tx.query(`insert into public.client_notes (athlete_id, body) values ($1, 'x')`, [stranger.athleteId]))).rejects.toThrow(
      /row-level security/,
    )
    await expect(
      asTrainer((tx) => tx.query(`insert into public.client_notes (trainer_id, athlete_id, body) values ($1, $2, 'x')`, [coach2.userId, client.athleteId])),
    ).rejects.toThrow(/row-level security/)
    await expect(asTrainer((tx) => tx.query(`insert into public.client_notes (athlete_id, body) values ($1, '  ')`, [client.athleteId]))).rejects.toThrow(
      /check constraint/,
    )
    await expect(
      asTrainer((tx) =>
        tx.query(`insert into public.client_notes (athlete_id, kind, exercise_id, muscle_group) values ($1, 'avoid', $2, 'chest')`, [client.athleteId, benchId]),
      ),
    ).rejects.toThrow(/check constraint/)
    await expect(
      asTrainer((tx) => tx.query(`update public.client_notes set trainer_id = $1 where athlete_id = $2`, [coach2.userId, client.athleteId])),
    ).rejects.toThrow(/permission denied/)
  })

  it('moves notes on merge and drops them when the client is unlinked', async () => {
    const offline = await asTrainer(async (tx) => (await rows<{ id: string }>(tx, `select public.create_offline_client('Нотатки офлайн') as id`))[0].id)
    await asTrainer((tx) => tx.query(`insert into public.client_notes (athlete_id, body) values ($1, 'Болить коліно')`, [offline]))
    await asTrainer((tx) => tx.query(`select public.merge_clients($1, $2)`, [offline, client.athleteId]))
    expect(await asTrainer((tx) => rows(tx, `select body from public.client_notes where athlete_id = $1 and body = 'Болить коліно'`, [client.athleteId]))).toHaveLength(1)

    await asTrainer((tx) => tx.query(`delete from public.trainer_athletes where trainer_id = $1 and athlete_id = $2`, [trainer.userId, client.athleteId]))
    expect(await rows(db, `select id from public.client_notes where athlete_id = $1`, [client.athleteId])).toEqual([])
  })
})

describe('split sessions', () => {
  const asTrainer = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(trainer.userId, fn)
  let olia: { userId: string; athleteId: string } // client with an account
  let maks: string // offline client
  let maksPackage: string

  const start = (athletes: string[], memberships: (string | null)[] | null = null, template: string | null = null) =>
    asTrainer(async (tx) => (await rows<{ id: string }>(tx, `select public.start_group_workout($1::uuid[], $2::uuid[], $3) as id`, [athletes, memberships, template]))[0].id)

  const groupWorkouts = (groupId: string) =>
    rows<{ id: string; athlete_id: string; membership_id: string | null; finished_at: string | null; title: string }>(
      db,
      `select id, athlete_id, membership_id, finished_at, title from public.workouts where group_id = $1 order by athlete_id`,
      [groupId],
    )

  /** One bench exercise for the workout, sets [weight, reps, done?]. */
  const addBench = (workoutId: string, sets: [number, number, boolean][]) =>
    asTrainer(async (tx) => {
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [workoutId, benchId],
      )
      for (const [i, [kg, reps, done]] of sets.entries()) {
        await tx.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, $2, $3, $4, $5)`, [
          we.id,
          i + 1,
          kg,
          reps,
          done ? new Date().toISOString() : null,
        ])
      }
    })

  beforeAll(async () => {
    olia = await createUser('Olia')
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [trainer.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, olia.athleteId])
    maks = await asTrainer(async (tx) => (await rows<{ id: string }>(tx, `select public.create_offline_client('Макс') as id`))[0].id)
    maksPackage = await asTrainer(async (tx) =>
      (
        await rows<{ id: string }>(
          tx,
          `insert into public.memberships (athlete_id, kind, trainer_id, sessions_total) values ($1, 'trainer', $2, 10) returning id`,
          [maks, trainer.userId],
        )
      )[0].id,
    )
  })

  it("starts one workout per client, charged to each client's own package", async () => {
    const groupId = await start([olia.athleteId, maks], [null, maksPackage])
    const workouts = await groupWorkouts(groupId)
    expect(workouts).toHaveLength(2)
    expect(new Map(workouts.map((w) => [w.athlete_id, w.membership_id]))).toEqual(
      new Map([
        [olia.athleteId, null],
        [maks, maksPackage],
      ]),
    )
    // Each client sees only their own workout of the session.
    const seen = await asUser(olia.userId, (tx) => rows(tx, `select athlete_id from public.workouts where group_id = $1`, [groupId]))
    expect(seen).toEqual([{ athlete_id: olia.athleteId }])
    // A client already training can't be added to another session.
    await expect(start([olia.athleteId, maks])).rejects.toThrow(/in progress/)
    await asTrainer((tx) => tx.query(`delete from public.workouts where group_id = $1`, [groupId]))
  })

  it('refuses fewer than two clients, duplicates, strangers and foreign packages', async () => {
    const stranger = await createUser('Splitstranger')
    await expect(start([maks])).rejects.toThrow(/2 to 10/)
    await expect(start([maks, maks])).rejects.toThrow(/once/)
    await expect(start([maks, olia.athleteId], [maksPackage])).rejects.toThrow(/one package/)
    await expect(start([maks, stranger.athleteId])).rejects.toThrow(/not your client/)
    await expect(start([olia.athleteId, maks], [maksPackage, null])).rejects.toThrow(/own package/)
    // Nothing was left behind by the refused starts.
    expect(await rows(db, `select id from public.workouts where athlete_id = any($1) and finished_at is null`, [[maks, olia.athleteId]])).toEqual([])
  })

  it("prefills a template for each client from their own last time", async () => {
    const prev = await start([olia.athleteId, maks])
    const [a, b] = await groupWorkouts(prev)
    const kgOf = (athleteId: string) => (athleteId === maks ? 80 : 40)
    await addBench(a.id, [[kgOf(a.athlete_id), 8, true]])
    await addBench(b.id, [[kgOf(b.athlete_id), 8, true]])
    await asTrainer((tx) => tx.query(`select * from public.finish_group_workout($1)`, [prev]))

    const templateId = await asTrainer(async (tx) => {
      const [tpl] = await rows<{ id: string }>(tx, `insert into public.templates (owner_id, name) values ($1, 'Спліт груди') returning id`, [
        trainer.userId,
      ])
      await tx.query(`insert into public.template_exercises (template_id, exercise_id, position, target_sets) values ($1, $2, 0, 2)`, [
        tpl.id,
        benchId,
      ])
      return tpl.id
    })
    const groupId = await start([olia.athleteId, maks], null, templateId)
    const sets = await rows<{ athlete_id: string; title: string; weight_kg: string }>(
      db,
      `select w.athlete_id, w.title, s.weight_kg from public.workouts w
       join public.workout_exercises we on we.workout_id = w.id
       join public.sets s on s.workout_exercise_id = we.id
       where w.group_id = $1 order by w.athlete_id, s.position`,
      [groupId],
    )
    expect(sets).toHaveLength(4)
    for (const s of sets) {
      expect(s.title).toBe('Спліт груди')
      expect(Number(s.weight_kg)).toBe(kgOf(s.athlete_id))
    }
    await asTrainer((tx) => tx.query(`delete from public.workouts where group_id = $1`, [groupId]))
  })

  it('keeps the whole session open while one client trains, and the group fixed', async () => {
    const groupId = await start([olia.athleteId, maks])
    const [a] = await groupWorkouts(groupId)
    await db.query(`update public.workouts set last_activity_at = now() - interval '1 hour' where group_id = $1`, [groupId])
    await addBench(a.id, [[50, 10, true]])
    const fresh = await rows<{ fresh: boolean }>(
      db,
      `select last_activity_at > now() - interval '1 minute' as fresh from public.workouts where group_id = $1`,
      [groupId],
    )
    expect(fresh).toEqual([{ fresh: true }, { fresh: true }])

    // Nobody moves a workout into or out of a session afterwards.
    await asUser(olia.userId, (tx) => tx.query(`update public.workouts set group_id = null where athlete_id = $1 and group_id = $2`, [olia.athleteId, groupId]))
    expect(await groupWorkouts(groupId)).toHaveLength(2)
    await asTrainer((tx) => tx.query(`delete from public.workouts where group_id = $1`, [groupId]))
  })

  it('saves clients who trained, drops the ones who did nothing, and only for the trainer', async () => {
    const groupId = await start([olia.athleteId, maks], [null, maksPackage])
    const workouts = await groupWorkouts(groupId)
    const oliaW = workouts.find((w) => w.athlete_id === olia.athleteId)!
    const maksW = workouts.find((w) => w.athlete_id === maks)!

    await addBench(maksW.id, [[60, 8, false]])
    await expect(asTrainer((tx) => tx.query(`select * from public.finish_group_workout($1)`, [groupId]))).rejects.toThrow(/no completed sets/)

    await addBench(oliaW.id, [[40, 10, true], [40, 10, false]])
    await expect(asUser(olia.userId, (tx) => tx.query(`select * from public.finish_group_workout($1)`, [groupId]))).rejects.toThrow(/not found/)
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select * from public.finish_group_workout($1)`, [groupId]))).rejects.toThrow(/not found/)

    const result = await asTrainer((tx) =>
      rows<{ workout_id: string; completed_sets: number }>(tx, `select * from public.finish_group_workout($1, $2)`, [
        groupId,
        JSON.stringify({ [oliaW.id]: 'Груди' }),
      ]),
    )
    expect(result).toEqual([
      { workout_id: oliaW.id, athlete_id: olia.athleteId, completed_sets: 1 },
      { workout_id: maksW.id, athlete_id: maks, completed_sets: 0 },
    ])
    const left = await groupWorkouts(groupId)
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ id: oliaW.id, title: 'Груди' })
    expect(left[0].finished_at).not.toBeNull()
    // Maks didn't train: no workout, no session charged.
    const [usage] = await rows(db, `select sessions_used from public.membership_usage where id = $1`, [maksPackage])
    expect(usage.sessions_used).toBe(0)
  })
})

describe('drop sets', () => {
  let dropper: { userId: string; athleteId: string }
  const items = (...list: Record<string, unknown>[]) => JSON.stringify(list)
  const asDropper = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(dropper.userId, fn)

  /** A workout with one bench exercise and these sets: [weight, reps, done, isDrop]. */
  async function workoutWith(sets: [number, number, boolean, boolean][], finished = true) {
    return asDropper(async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id) values ($1) returning id`, [dropper.athleteId])
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      for (const [i, [weight, reps, done, drop]] of sets.entries()) {
        await tx.query(
          `insert into public.sets (workout_exercise_id, position, weight_kg, reps, is_drop, completed_at)
           values ($1, $2, $3, $4, $5, case when $6 then now() end)`,
          [we.id, i + 1, weight, reps, drop, done],
        )
      }
      if (finished) await tx.query(`update public.workouts set finished_at = now() where id = $1`, [w.id])
      return { workoutId: w.id, workoutExerciseId: we.id }
    })
  }

  const setsOf = (tx: Transaction, workoutExerciseId: string) =>
    rows<{ id: string; position: number; weight_kg: string; reps: number; is_drop: boolean }>(
      tx,
      `select id, position, weight_kg, reps, is_drop from public.sets where workout_exercise_id = $1 order by position`,
      [workoutExerciseId],
    )

  beforeAll(async () => {
    dropper = await createUser('Dropper')
  })

  it('counts a chain as one set with its full volume, and takes records from the first set only', async () => {
    const { workoutId } = await workoutWith([
      [80, 6, true, false],
      [60, 10, true, true],
      [40, 15, true, true],
    ])
    await asDropper(async (tx) => {
      const [summary] = await rows(tx, `select set_count, volume_kg from public.workout_summaries where id = $1`, [workoutId])
      expect(summary).toEqual({ set_count: 1, volume_kg: '1680.00' }) // 480 + 600 + 600
      const [rec] = await rows(tx, `select best_weight_kg, best_reps, best_set_volume_kg from public.exercise_records($1)`, [
        dropper.athleteId,
      ])
      // with drops, 40×15 would be the best reps and 60×10 the best set volume
      expect(rec).toEqual({ best_weight_kg: '80.00', best_reps: 6, best_set_volume_kg: '480.00' })
      const last = await rows(tx, `select weight_kg, reps, is_drop from public.last_performance($1, $2)`, [dropper.athleteId, benchId])
      expect(last).toEqual([
        { weight_kg: '80.00', reps: 6, is_drop: false },
        { weight_kg: '60.00', reps: 10, is_drop: true },
        { weight_kg: '40.00', reps: 15, is_drop: true },
      ])
    })
  })

  it('keeps a per-exercise drop size between 5% and 50%', async () => {
    await asDropper((tx) =>
      tx.query(`insert into public.athlete_exercise_settings (athlete_id, exercise_id, drop_pct) values ($1, $2, 30)`, [dropper.athleteId, benchId]),
    )
    await expect(
      asDropper((tx) => tx.query(`update public.athlete_exercise_settings set drop_pct = 80 where athlete_id = $1`, [dropper.athleteId])),
    ).rejects.toThrow(/drop_pct_check/)
  })

  it('never marks a drop as a warm-up', async () => {
    await expect(workoutWith([[80, 10, true, false]]).then(({ workoutExerciseId }) =>
      asDropper((tx) => tx.query(`update public.sets set is_warmup = true, is_drop = true where workout_exercise_id = $1`, [workoutExerciseId])),
    )).rejects.toThrow(/sets_drop_not_warmup/)
  })

  it('adds a drop right after its chain and moves the sets below it down', async () => {
    const { workoutExerciseId } = await workoutWith(
      [
        [80, 10, false, false],
        [80, 10, false, false],
      ],
      false,
    )
    await asDropper(async (tx) => {
      const [first, second] = await setsOf(tx, workoutExerciseId)
      const drop1 = crypto.randomUUID()
      const drop2 = crypto.randomUUID()
      await tx.query(`select public.add_drop_set($1, $2, 62.5)`, [drop1, first.id])
      await tx.query(`select public.add_drop_set($1, $2, 50, 6)`, [drop2, drop1])
      // a retry after a lost response changes nothing
      await tx.query(`select public.add_drop_set($1, $2, 62.5)`, [drop1, first.id])
      expect(await setsOf(tx, workoutExerciseId)).toEqual([
        { id: first.id, position: 1, weight_kg: '80.00', reps: 10, is_drop: false },
        { id: drop1, position: 2, weight_kg: '62.50', reps: 0, is_drop: true },
        { id: drop2, position: 3, weight_kg: '50.00', reps: 6, is_drop: true },
        { id: second.id, position: 4, weight_kg: '80.00', reps: 10, is_drop: false },
      ])
    })
  })

  it("doesn't add drops after a warm-up or into someone else's workout", async () => {
    const { workoutExerciseId } = await workoutWith([[20, 10, false, false]], false)
    const [warmup] = await asDropper(async (tx) => {
      await tx.query(`update public.sets set is_warmup = true where workout_exercise_id = $1`, [workoutExerciseId])
      return setsOf(tx, workoutExerciseId)
    })
    await expect(asDropper((tx) => tx.query(`select public.add_drop_set($1, $2, 10)`, [crypto.randomUUID(), warmup.id]))).rejects.toThrow(
      /follows a working set/,
    )
    await expect(asUser(bohdan.userId, (tx) => tx.query(`select public.add_drop_set($1, $2, 10)`, [crypto.randomUUID(), warmup.id]))).rejects.toThrow(
      /not found/,
    )
  })

  it('plans drops in a template, "as many as you can" included, and starts them as drops', async () => {
    const plan = [
      { w: 40, r: 10, warmup: true },
      { w: 80, r: 10 },
      { w: 80, r: 10 },
      { w: 60, r: 0, drop: true },
      { w: 40, r: 8, drop: true },
    ]
    await asDropper(async (tx) => {
      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Дропи', null, $1::jsonb) as id`, [
        items({ exercise_id: benchId, sets: plan }),
      ])
      const [te] = await rows(tx, `select target_sets from public.template_exercises where template_id = $1`, [tpl.id])
      expect(te).toEqual({ target_sets: 2 })
      const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [dropper.athleteId, tpl.id])
      const sets = await rows(
        tx,
        `select s.weight_kg, s.reps, s.is_warmup, s.is_drop from public.sets s
         join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by s.position`,
        [w.id],
      )
      expect(sets).toEqual([
        { weight_kg: '40.00', reps: 10, is_warmup: true, is_drop: false },
        { weight_kg: '80.00', reps: 10, is_warmup: false, is_drop: false },
        { weight_kg: '80.00', reps: 10, is_warmup: false, is_drop: false },
        { weight_kg: '60.00', reps: 0, is_warmup: false, is_drop: true },
        { weight_kg: '40.00', reps: 8, is_warmup: false, is_drop: true },
      ])
      await tx.query(`delete from public.workouts where id = $1`, [w.id])
    })
  })

  it('rejects drops that follow nothing, a warm-up, or are warm-ups themselves', async () => {
    for (const bad of [
      [{ w: 60, r: 0, drop: true }],
      [{ w: 20, r: 10, warmup: true }, { w: 15, r: 0, drop: true }],
      [{ w: 80, r: 10 }, { w: 60, r: 8, drop: true, warmup: true }],
      [{ w: 80, r: 10 }, { w: 60, r: 8, drop: 'yes' }],
      [{ w: 80, r: 0 }],
    ]) {
      await expect(
        asDropper((tx) => tx.query(`select public.save_template(null, 'x', null, $1::jsonb)`, [items({ exercise_id: benchId, sets: bad })])),
      ).rejects.toThrow(/template_exercises_sets_valid/)
    }
  })

  it("numbers template sets by last time's working sets and brings their drops back", async () => {
    await workoutWith([
      [70, 10, true, false],
      [50, 10, true, true],
      [75, 8, true, false],
    ])
    await asDropper(async (tx) => {
      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Просто', null, $1::jsonb) as id`, [
        items({ exercise_id: benchId, target_sets: 2 }),
      ])
      const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [dropper.athleteId, tpl.id])
      const sets = await rows(
        tx,
        `select s.weight_kg, s.reps, s.is_drop from public.sets s
         join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by s.position`,
        [w.id],
      )
      expect(sets).toEqual([
        { weight_kg: '70.00', reps: 10, is_drop: false },
        { weight_kg: '50.00', reps: 10, is_drop: true },
        { weight_kg: '75.00', reps: 8, is_drop: false },
      ])
      await tx.query(`delete from public.workouts where id = $1`, [w.id])
    })
  })
})

describe('supersets', () => {
  let supa: { userId: string; athleteId: string }
  let other: { userId: string; athleteId: string }
  let squatId: string
  let rowId: string

  beforeAll(async () => {
    const [squat] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`)
    squatId = squat.id
    supa = await createUser('Supa')
    other = await createUser('Othersupa')
  })

  const exercisesOf = (tx: Transaction, workoutId: string) =>
    rows(tx, `select exercise_id, position, superset from public.workout_exercises where workout_id = $1 order by position`, [workoutId])

  it('keeps supersets from a template in the workout started from it', async () => {
    await asUser(supa.userId, async (tx) => {
      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Суперсети', null, $1::jsonb) as id`, [
        JSON.stringify([
          { exercise_id: benchId, target_sets: 2, superset: 1 },
          { exercise_id: squatId, target_sets: 2, superset: 1 },
          { exercise_id: benchId, target_sets: 1 },
        ]),
      ])
      const saved = await rows(tx, `select position, superset from public.template_exercises where template_id = $1 order by position`, [tpl.id])
      expect(saved).toEqual([
        { position: 0, superset: 1 },
        { position: 1, superset: 1 },
        { position: 2, superset: null },
      ])
      const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [supa.athleteId, tpl.id])
      expect(await exercisesOf(tx, w.id)).toEqual([
        { exercise_id: benchId, position: 0, superset: 1 },
        { exercise_id: squatId, position: 1, superset: 1 },
        { exercise_id: benchId, position: 2, superset: null },
      ])

      // grouping and ungrouping during the workout
      await tx.query(`update public.workout_exercises set superset = 2 where workout_id = $1 and position = 2`, [w.id])
      await tx.query(`update public.workout_exercises set superset = null where workout_id = $1 and position = 0`, [w.id])
      expect((await exercisesOf(tx, w.id)).map((e) => e.superset)).toEqual([null, 1, 2])
      return w.id
    }).then(async (workoutId) => {
      await expect(
        asUser(supa.userId, (tx) => tx.query(`update public.workout_exercises set superset = 0 where workout_id = $1`, [workoutId])),
      ).rejects.toThrow(/check/)
      await db.query(`delete from public.workouts where id = $1`, [workoutId])
    })
  })

  it("doesn't let anyone else regroup the exercises", async () => {
    const weId = await asUser(supa.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id) values ($1) returning id`, [supa.athleteId])
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position, superset) values ($1, $2, 0, 1) returning id`,
        [w.id, benchId],
      )
      return we.id
    })
    await asUser(other.userId, async (tx) => {
      const updated = await tx.query(`update public.workout_exercises set superset = null where id = $1`, [weId])
      expect(updated.affectedRows).toBe(0)
    })
    const [we] = await rows(db, `select superset from public.workout_exercises where id = $1`, [weId])
    expect(we.superset).toBe(1)
    await db.query(`delete from public.workouts where athlete_id = $1`, [supa.athleteId])
  })

  it('keeps supersets in plans: saving, copying, building from templates and starting', async () => {
    await asUser(supa.userId, async (tx) => {
      const day = crypto.randomUUID()
      rowId = crypto.randomUUID()
      const planDays = JSON.stringify([
        {
          id: day,
          name: 'A',
          rows: [
            { id: rowId, exercise_id: benchId, superset: 3, cells: [{ week: 1, sets: [{ w: 50, r: 10 }] }] },
            { id: crypto.randomUUID(), exercise_id: squatId, superset: 3, cells: [{ week: 1, sets: [{ w: 70, r: 10 }] }] },
            { id: crypto.randomUUID(), exercise_id: benchId, cells: [] },
          ],
        },
      ])
      const [plan] = await rows<{ id: string }>(tx, `select public.save_plan(null, $1, 'План', null, 2, $2::jsonb) as id`, [
        supa.athleteId,
        planDays,
      ])
      const groupsOf = (planId: string) =>
        rows(
          tx,
          `select r.position, r.superset from public.plan_rows r join public.plan_days d on d.id = r.plan_day_id
           where d.plan_id = $1 order by d.position, r.position`,
          [planId],
        ).then((list) => list.map((r) => r.superset))
      expect(await groupsOf(plan.id)).toEqual([3, 3, null])

      const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_plan($1, 1, $2) as id`, [plan.id, day])
      expect((await exercisesOf(tx, w.id)).map((e) => e.superset)).toEqual([3, 3, null])
      await tx.query(`delete from public.workouts where id = $1`, [w.id])

      const [copy] = await rows<{ id: string }>(tx, `select public.copy_plan($1, null) as id`, [plan.id])
      expect(await groupsOf(copy.id)).toEqual([3, 3, null])

      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'T', null, $1::jsonb) as id`, [
        JSON.stringify([{ exercise_id: benchId, superset: 1 }, { exercise_id: squatId, superset: 1 }]),
      ])
      const [fromTpl] = await rows<{ id: string }>(tx, `select public.create_plan_from_templates(null, 'З шаблону', 1, $1::uuid[]) as id`, [
        [tpl.id],
      ])
      expect(await groupsOf(fromTpl.id)).toEqual([1, 1])
    })
  })
})

describe('admin overview', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let fresh: { userId: string; athleteId: string }

  type Overview = Record<string, number | string | null>
  const overview = (days = 7, tz = 'UTC') =>
    asUser(admin.userId, async (tx) => {
      const [{ o }] = await rows<{ o: Overview }>(tx, `select public.admin_overview($1, $2) as o`, [days, tz])
      return o
    })

  beforeAll(async () => {
    admin = await createUser('OverviewAdmin')
    coach = await createUser('OverviewCoach')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coach.userId])
  })

  it('keeps the overview RPCs for admins and activity rows out of reach', async () => {
    for (const sql of [
      `select public.admin_overview(7, 'UTC')`,
      `select * from public.admin_activity_series(7, 'UTC')`,
      `select * from public.admin_live_workouts()`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
    await expect(
      asUser(coach.userId, (tx) => tx.query(`select * from public.user_activity_days`)),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asUser(coach.userId, (tx) =>
        tx.query(`insert into public.user_activity_days (user_id, day) values ($1, current_date)`, [coach.userId]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        await tx.query(`select public.touch_activity('UTC')`)
      }),
    ).rejects.toThrow(/permission denied/)
  })

  it('records one activity row per user per day, whatever the time zone name', async () => {
    await asUser(coach.userId, async (tx) => {
      await tx.query(`select public.touch_activity('Europe/Kyiv')`)
      await tx.query(`select public.touch_activity('Europe/Kyiv')`)
    })
    await asUser(admin.userId, (tx) => tx.query(`select public.touch_activity('Not/AZone')`))
    const days = await rows<{ user_id: string; n: number }>(
      db,
      `select user_id, count(*)::int as n from public.user_activity_days where user_id = any($1) group by user_id`,
      [[coach.userId, admin.userId]],
    )
    expect(days).toHaveLength(2)
    expect(days.every((d) => d.n === 1)).toBe(true)
  })

  it('counts new users, active users, workouts and live sessions', async () => {
    const before = await overview()

    fresh = await createUser('OverviewFresh')
    await asUser(fresh.userId, async (tx) => {
      await tx.query(`select public.touch_activity('UTC')`)
      await tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Сам', now())`, [
        fresh.athleteId,
      ])
      // Eight days ago: the previous 7-day period.
      await tx.query(
        `insert into public.workouts (athlete_id, title, started_at, finished_at)
         values ($1, 'Давно', now() - interval '8 days', now() - interval '8 days')`,
        [fresh.athleteId],
      )
    })
    await asUser(coach.userId, async (tx) => {
      const [client] = await rows<{ id: string }>(tx, `select public.create_offline_client('Офлайн Огляд') as id`)
      await tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'З тренером', now())`, [
        client.id,
      ])
      const [live] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title) values ($1, 'Зараз') returning id`,
        [client.id],
      )
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [live.id, benchId],
      )
      await tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at)
         values ($1, 0, 40, 12, now()), ($1, 1, 40, 12, null)`,
        [we.id],
      )
    })

    const after = await overview()
    const delta = (key: string) => Number(after[key]) - Number(before[key])
    expect(delta('users_total')).toBe(1)
    expect(delta('users_new')).toBe(1)
    expect(delta('clients')).toBe(1)
    expect(delta('clients_offline')).toBe(1)
    expect(delta('workouts')).toBe(2)
    expect(delta('workouts_with_trainer')).toBe(1)
    expect(delta('workouts_prev')).toBe(1)
    // fresh (own workout) + coach (ran a session); the coach had no workouts before.
    expect(delta('trained')).toBe(2)
    expect(delta('trained_prev')).toBe(1)
    expect(delta('opened')).toBe(1)
    expect(delta('live')).toBe(1)
    expect(after.tracking_since).toBeTruthy()

    // An unknown time zone falls back to UTC instead of failing.
    expect(await overview(7, 'Not/AZone')).toEqual(after)
  })

  it('returns a row per day with active users over day, week and month', async () => {
    const { users_total: usersTotal } = await overview()
    await asUser(admin.userId, async (tx) => {
      const series = await rows<Record<string, number | string | Date | null>>(
        tx,
        `select * from public.admin_activity_series(7, 'UTC')`,
      )
      expect(series).toHaveLength(7)
      const today = series[6]
      const [{ today: todayDate }] = await rows<{ today: string }>(tx, `select (now() at time zone 'UTC')::date::text as today`)
      expect(String(today.day instanceof Date ? today.day.toISOString().slice(0, 10) : today.day)).toBe(todayDate)
      expect(today.users_total).toBe(Number(usersTotal))
      expect(today.workouts_self).toBeGreaterThanOrEqual(1)
      expect(today.workouts_with_trainer).toBeGreaterThanOrEqual(1)
      expect(Number(today.trained_w)).toBeGreaterThanOrEqual(Number(today.trained_d))
      expect(Number(today.trained_m)).toBeGreaterThanOrEqual(Number(today.trained_w))
      // Tracking started today: a whole week or month isn't measured yet, so those stay empty.
      // admin + fresh opened today in UTC (the coach's Kyiv day may already be tomorrow).
      expect(today.opened_d).toBeGreaterThanOrEqual(2)
      expect(today.opened_w).toBeNull()
      expect(today.opened_m).toBeNull()
      expect(series[0].opened_d).toBeNull()
    })
  })

  it('lists live workouts with the trainer running them', async () => {
    const live = await asUser(admin.userId, (tx) =>
      rows(tx, `select title, athlete_name, trainer_id, trainer_name, exercise_count, done_sets from public.admin_live_workouts()`),
    )
    expect(live).toContainEqual({
      title: 'Зараз',
      athlete_name: 'Офлайн Огляд',
      trainer_id: coach.userId,
      trainer_name: 'OverviewCoach',
      exercise_count: 1,
      done_sets: 1,
    })
  })
})

describe('admin users and content', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let member: { userId: string; athleteId: string }
  let offlineClientId: string

  beforeAll(async () => {
    admin = await createUser('ContentAdmin')
    coach = await createUser('ContentCoach')
    member = await createUser('ContentMember')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coach.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [
      coach.userId,
      member.athleteId,
    ])

    await asUser(member.userId, async (tx) => {
      await tx.query(`select public.touch_activity('UTC')`)
      await tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Сама', now())`, [
        member.athleteId,
      ])
    })
    await asUser(coach.userId, async (tx) => {
      await tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'З коучем', now())`, [
        member.athleteId,
      ])
      const [client] = await rows<{ id: string }>(tx, `select public.create_offline_client('Офлайн Контент') as id`)
      offlineClientId = client.id
      await tx.query(`insert into public.workouts (athlete_id, title, finished_at) values ($1, 'Офлайн', now())`, [
        client.id,
      ])
      // Still running: not counted anywhere yet.
      await tx.query(`insert into public.workouts (athlete_id, title) values ($1, 'Триває')`, [client.id])

      await tx.query(
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Мій тренажер', 'back', 'machine', $1)`,
        [coach.userId],
      )
      const [tpl] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Спина', null, $1::jsonb) as id`, [
        JSON.stringify([{ exercise_id: benchId }]),
      ])
      await tx.query(`select public.save_program(null, 'Сплит', $1::uuid[])`, [[tpl.id]])
      await tx.query(`select public.save_plan(null, null, 'Хвиля', null, 4, $1::jsonb)`, [
        JSON.stringify([{ id: crypto.randomUUID(), name: 'A', rows: [] }]),
      ])
    })
  })

  it('keeps the new admin RPCs for admins only', async () => {
    for (const sql of [
      `select public.admin_user('${member.userId}')`,
      `select * from public.admin_content()`,
      `select * from public.admin_workouts_export(7, 'UTC')`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
  })

  it('lists users with their workouts, sessions and last activity', async () => {
    const users = await asUser(admin.userId, (tx) =>
      rows<{
        id: string
        clients_count: number
        workouts_count: number
        sessions_count: number
        last_workout_at: string | null
        last_opened_on: unknown
      }>(tx, `select id, clients_count, workouts_count, sessions_count, last_workout_at, last_opened_on from public.admin_users()`),
    )
    const coachRow = users.find((u) => u.id === coach.userId)!
    const memberRow = users.find((u) => u.id === member.userId)!
    expect(coachRow).toMatchObject({ clients_count: 2, workouts_count: 0, sessions_count: 2, last_opened_on: null })
    expect(coachRow.last_workout_at).not.toBeNull()
    expect(memberRow).toMatchObject({ clients_count: 0, workouts_count: 2, sessions_count: 0 })
    expect(memberRow.last_opened_on).not.toBeNull()
  })

  it("shows one user's counters, trainers and created content", async () => {
    await asUser(admin.userId, async (tx) => {
      const [{ u: m }] = await rows<{ u: Record<string, unknown> }>(tx, `select public.admin_user($1) as u`, [member.userId])
      expect(m).toMatchObject({
        id: member.userId,
        athlete_id: member.athleteId,
        workouts_count: 2,
        workouts_with_trainer: 1,
        sessions_count: 0,
        opened_days_30: 1,
        trainers: [{ id: coach.userId, display_name: 'ContentCoach' }],
      })

      const [{ u: c }] = await rows<{ u: Record<string, unknown> }>(tx, `select public.admin_user($1) as u`, [coach.userId])
      expect(c).toMatchObject({
        workouts_count: 0,
        sessions_count: 2,
        clients_count: 2,
        custom_exercises: 1,
        templates: 1,
        programs: 1,
        plan_templates: 1,
        client_plans: 0,
        trainers: [],
      })

      const [{ u: missing }] = await rows<{ u: unknown }>(tx, `select public.admin_user(gen_random_uuid()) as u`)
      expect(missing).toBeNull()
    })
  })

  it('feeds created content newest first, by kind and owner, page by page', async () => {
    await asUser(admin.userId, async (tx) => {
      const all = await rows<{ kind: string; name: string; owner_name: string; created_at: string; id: string; info: Record<string, unknown> }>(
        tx,
        `select kind, name, owner_name, created_at, id, info from public.admin_content(null, $1)`,
        [coach.userId],
      )
      expect(all.map((r) => r.kind).sort()).toEqual(['exercise', 'plan', 'program', 'template'])
      expect(all.every((r) => r.owner_name === 'ContentCoach')).toBe(true)
      expect(all.find((r) => r.kind === 'template')!.info).toEqual({ exercises: 1, uses: 0 })
      expect(all.find((r) => r.kind === 'exercise')!.info).toMatchObject({ muscle_group: 'back', uses: 0, archived: false })
      expect(all.find((r) => r.kind === 'plan')!.info).toMatchObject({ weeks: 4, days: 1, athlete_name: null })

      const templates = await rows<{ kind: string }>(tx, `select kind from public.admin_content('template', $1)`, [coach.userId])
      expect(templates).toEqual([{ kind: 'template' }])

      // Everything was created in one transaction (same created_at): the id breaks the tie.
      const first = await rows<{ id: string; created_at: string }>(
        tx,
        `select id, created_at from public.admin_content(null, $1, null, null, 2)`,
        [coach.userId],
      )
      expect(first).toHaveLength(2)
      const last = first[1]
      const rest = await rows<{ id: string }>(tx, `select id from public.admin_content(null, $1, $2, $3, 2)`, [
        coach.userId,
        last.created_at,
        last.id,
      ])
      expect(rest).toHaveLength(2)
      expect([...first, ...rest].map((r) => r.id).sort()).toEqual(all.map((r) => r.id).sort())
    })
    await expect(
      asUser(admin.userId, (tx) => tx.query(`select * from public.admin_content('selfie')`)),
    ).rejects.toThrow(/unknown content kind/)
  })

  it('exports finished workouts with who ran them', async () => {
    const exported = await asUser(admin.userId, (tx) =>
      rows<{ title: string; athlete_name: string; athlete_has_account: boolean; trainer_name: string | null }>(
        tx,
        `select title, athlete_name, athlete_has_account, trainer_name from public.admin_workouts_export(7, 'UTC')
         where athlete_name in ('ContentMember', 'Офлайн Контент')`,
      ),
    )
    expect(exported).toHaveLength(3)
    expect(exported).toEqual(
      expect.arrayContaining([
        { title: 'Сама', athlete_name: 'ContentMember', athlete_has_account: true, trainer_name: null },
        { title: 'З коучем', athlete_name: 'ContentMember', athlete_has_account: true, trainer_name: 'ContentCoach' },
        { title: 'Офлайн', athlete_name: 'Офлайн Контент', athlete_has_account: false, trainer_name: 'ContentCoach' },
      ]),
    )
    expect(offlineClientId).toBeTruthy()
  })
})

describe('admin analytics', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let member: { userId: string; athleteId: string }
  let early: { userId: string; athleteId: string }
  let earlyQuiet: { userId: string; athleteId: string }
  let offlineId: string
  let customUsedId: string

  const finished = (athleteId: string, createdBy: string, startedSql = 'now()', groupId: string | null = null) =>
    rows<{ id: string }>(
      db,
      `insert into public.workouts (athlete_id, created_by, title, started_at, finished_at, group_id)
       values ($1, $2, 'x', ${startedSql}, ${startedSql} + interval '1 hour', $3) returning id`,
      [athleteId, createdBy, groupId],
    ).then(([w]) => w.id)

  beforeAll(async () => {
    admin = await createUser('AnalyticsAdmin')
    coach = await createUser('AnalyticsCoach')
    member = await createUser('AnalyticsMember')
    early = await createUser('AnalyticsEarly')
    earlyQuiet = await createUser('AnalyticsEarlyQuiet')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coach.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [coach.userId, member.athleteId])
    offlineId = await asUser(coach.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.create_offline_client('Аналітика Офлайн') as id`)
      return r.id
    })

    // Two users registered two weeks ago (Monday 01:00 UTC); both trained that week, one came back this week.
    const twoWeeksAgo = `date_trunc('week', now() at time zone 'UTC') at time zone 'UTC' - interval '14 days' + interval '1 hour'`
    await db.query(`update public.profiles set created_at = ${twoWeeksAgo} where id = any($1)`, [[early.userId, earlyQuiet.userId]])
    await finished(early.athleteId, early.userId, twoWeeksAgo)
    await finished(earlyQuiet.athleteId, earlyQuiet.userId, twoWeeksAgo)
    await finished(early.athleteId, early.userId)

    // Coach: two sessions now (one a group session of two clients counts twice), one 40 days ago.
    const group = crypto.randomUUID()
    await finished(member.athleteId, coach.userId, 'now()', group)
    await finished(offlineId, coach.userId, 'now()', group)
    await finished(offlineId, coach.userId, `now() - interval '40 days'`)

    // Packages: one active, one ending in 3 days, one expired.
    await db.query(
      `insert into public.memberships (athlete_id, kind, trainer_id, starts_on, ends_on, sessions_total) values
       ($1, 'trainer', $2, current_date - 5, null, 10),
       ($1, 'trainer', $2, current_date - 5, current_date + 3, null),
       ($1, 'trainer', $2, current_date - 60, current_date - 1, 10)`,
      [member.athleteId, coach.userId],
    )
    await db.query(`insert into public.invites (trainer_id) values ($1)`, [coach.userId])
    await db.query(`insert into public.invites (trainer_id, used_at, used_by) values ($1, now(), $2)`, [
      coach.userId,
      member.userId,
    ])

    // A custom exercise used once with two working sets and a warm-up; another never used.
    const [custom] = await rows<{ id: string }>(
      db,
      `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Аналітична тяга', 'back', 'cable', $1) returning id`,
      [coach.userId],
    )
    customUsedId = custom.id
    await db.query(
      `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Ніким не вживана', 'back', 'cable', $1)`,
      [coach.userId],
    )
    const w = await finished(member.athleteId, member.userId)
    const [we] = await rows<{ id: string }>(
      db,
      `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
      [w, customUsedId],
    )
    await db.query(
      `insert into public.sets (workout_exercise_id, position, weight_kg, reps, is_warmup, completed_at) values
       ($1, 0, 20, 10, true, now()), ($1, 1, 50, 10, false, now()), ($1, 2, 50, 8, false, now()), ($1, 3, 50, 8, false, null)`,
      [we.id],
    )
  })

  it('keeps analytics for admins only', async () => {
    for (const sql of [
      `select * from public.admin_retention_cohorts(12, 'UTC')`,
      `select * from public.admin_trainers(30, 'UTC')`,
      `select * from public.admin_exercise_stats(30, 'UTC')`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
  })

  it('counts weekly retention per registration cohort', async () => {
    const cells = await asUser(admin.userId, (tx) =>
      rows<{ cohort: unknown; cohort_size: number; week_index: number; active: number }>(
        tx,
        `select cohort, cohort_size, week_index, active from public.admin_retention_cohorts(4, 'UTC')
         where cohort = (date_trunc('week', now() at time zone 'UTC') - interval '14 days')::date
         order by week_index`,
      ),
    )
    // Two weeks ago, last week and this week; the next week hasn't started.
    expect(cells.map((c) => [c.cohort_size, c.week_index, c.active])).toEqual([
      [2, 0, 2],
      [2, 1, 0],
      [2, 2, 1],
    ])
  })

  it("ranks trainers by sessions with clients, packages and invites", async () => {
    const list = await asUser(admin.userId, (tx) => rows<Record<string, unknown>>(tx, `select * from public.admin_trainers(30, 'UTC')`))
    expect(list.find((r) => r.trainer_id === coach.userId)).toMatchObject({
      display_name: 'AnalyticsCoach',
      is_trainer: true,
      clients: 2,
      clients_offline: 1,
      clients_active: 2,
      sessions: 2,
      sessions_prev: 1,
      group_sessions: 1,
      packages_active: 2,
      packages_expiring: 1,
      invites_created: 2,
      invites_used: 1,
    })
    // Plain users without permission or clients aren't trainers.
    expect(list.some((r) => r.trainer_id === member.userId)).toBe(false)
  })

  it('reports exercise use, including catalog exercises nobody did', async () => {
    const stats = await asUser(admin.userId, (tx) =>
      rows<{ exercise_id: string; slug: string | null; is_custom: boolean; workouts: number; athletes: number; sets: number; workouts_all_time: number }>(
        tx,
        `select exercise_id, slug, is_custom, workouts, athletes, sets, workouts_all_time from public.admin_exercise_stats(30, 'UTC')`,
      ),
    )
    expect(stats.find((s) => s.exercise_id === customUsedId)).toEqual({
      exercise_id: customUsedId,
      slug: null,
      is_custom: true,
      workouts: 1,
      athletes: 1,
      sets: 2,
      workouts_all_time: 1,
    })
    expect(stats.find((s) => s.slug === 'farmers_walk')).toMatchObject({ workouts: 0, sets: 0, is_custom: false })
    expect(stats.filter((s) => s.is_custom).every((s) => s.workouts > 0)).toBe(true)
    expect(stats.filter((s) => !s.is_custom)).toHaveLength(readCatalog().length)
  })
})

describe('admin moderation', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let clientId: string
  let customId: string
  let workoutId: string
  let stuckId: string
  let emptyId: string
  let squatId: string

  beforeAll(async () => {
    admin = await createUser('ModerationAdmin')
    coach = await createUser('ModerationCoach')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coach.userId])
    const [squat] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`)
    squatId = squat.id

    await asUser(coach.userId, async (tx) => {
      const [c] = await rows<{ id: string }>(tx, `select public.create_offline_client('Іван Петренко') as id`)
      clientId = c.id
      await tx.query(`select public.create_offline_client('  іван   петренко ')`)
      const [e] = await rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Жим Хаммер', 'chest', 'machine', $1) returning id`,
        [coach.userId],
      )
      customId = e.id
      await tx.query(`select public.save_template(null, 'З хаммером', null, $1::jsonb)`, [JSON.stringify([{ exercise_id: customId }])])
      await tx.query(`select public.save_plan(null, null, 'План з хаммером', null, 1, $1::jsonb)`, [
        JSON.stringify([{ id: crypto.randomUUID(), name: 'A', rows: [{ id: crypto.randomUUID(), exercise_id: customId, cells: [] }] }]),
      ])
    })

    const [w] = await rows<{ id: string }>(
      db,
      `insert into public.workouts (athlete_id, created_by, title, finished_at) values ($1, $2, 'Груди', now()) returning id`,
      [clientId, coach.userId],
    )
    workoutId = w.id
    const [we] = await rows<{ id: string }>(
      db,
      `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
      [workoutId, customId],
    )
    await db.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 0, 70, 10, now())`, [we.id])
    await db.query(`insert into public.client_notes (trainer_id, athlete_id, kind, exercise_id) values ($1, $2, 'avoid', $3)`, [
      coach.userId,
      clientId,
      customId,
    ])
    // The client already has bench settings (kept); the coach's own athlete only has the custom one (moved).
    await db.query(
      `insert into public.athlete_exercise_settings (athlete_id, exercise_id, setup_notes) values
       ($1, $2, 'хаммер клієнта'), ($1, $3, 'жим клієнта'), ($4, $2, 'хаммер тренера')`,
      [clientId, customId, benchId, coach.athleteId],
    )

    // Data quality fixtures: a forgotten session, an empty finished one, a squat jump and a 350 kg set.
    const [stuck] = await rows<{ id: string }>(
      db,
      `insert into public.workouts (athlete_id, created_by, title, started_at, last_activity_at)
       values ($1, $2, 'Забута', now() - interval '2 hours', now() - interval '90 minutes') returning id`,
      [clientId, coach.userId],
    )
    stuckId = stuck.id
    const [empty] = await rows<{ id: string }>(
      db,
      `insert into public.workouts (athlete_id, created_by, title, finished_at) values ($1, $2, 'Порожня', now()) returning id`,
      [clientId, coach.userId],
    )
    emptyId = empty.id
    for (const [days, weight] of [
      [20, 50],
      [10, 120],
      [5, 350],
    ]) {
      const [sw] = await rows<{ id: string }>(
        db,
        `insert into public.workouts (athlete_id, created_by, title, started_at, finished_at)
         values ($1, $2, 'Присід', now() - make_interval(days => $3), now() - make_interval(days => $3) + interval '1 hour') returning id`,
        [clientId, coach.userId, days],
      )
      const [swe] = await rows<{ id: string }>(
        db,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [sw.id, squatId],
      )
      await db.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 0, $2, 5, now())`, [
        swe.id,
        weight,
      ])
    }
  })

  it('keeps moderation for admins only', async () => {
    for (const sql of [
      `select * from public.admin_custom_exercises()`,
      `select * from public.admin_actions_log()`,
      `select public.admin_data_quality()`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
    await expect(asUser(coach.userId, (tx) => tx.query(`select * from public.admin_actions`))).rejects.toThrow(/permission denied/)
  })

  it('lists custom exercises with where they are used', async () => {
    const list = await asUser(admin.userId, (tx) =>
      rows(tx, `select id, name, owner_id, workouts, athletes, templates, plan_rows from public.admin_custom_exercises()`),
    )
    expect(list).toContainEqual({
      id: customId,
      name: 'Жим Хаммер',
      owner_id: coach.userId,
      workouts: 1,
      athletes: 1,
      templates: 1,
      plan_rows: 1,
    })
  })

  it('has no way to rewrite users\' exercises any more', async () => {
    const [{ fn }] = await rows<{ fn: string | null }>(db, `select to_regprocedure('public.admin_merge_exercise(uuid, text)')::text as fn`)
    expect(fn).toBeNull()
    // The custom exercise and everything that uses it are untouched.
    expect(await rows(db, `select exercise_id from public.workout_exercises where workout_id = $1`, [workoutId])).toEqual([
      { exercise_id: customId },
    ])
    const settings = await rows<{ athlete_id: string; setup_notes: string }>(
      db,
      `select athlete_id, setup_notes from public.athlete_exercise_settings where exercise_id = $1 and athlete_id = any($2) order by setup_notes`,
      [customId, [clientId, coach.athleteId]],
    )
    expect(settings.map((r) => r.setup_notes)).toEqual(['хаммер клієнта', 'хаммер тренера'])
  })

  it('logs trainer permission switches, only when something changes', async () => {
    await asUser(admin.userId, async (tx) => {
      await tx.query(`select public.admin_set_can_be_trainer($1, true)`, [coach.userId])
      await tx.query(`select public.admin_set_can_be_trainer($1, false)`, [coach.userId])
      await tx.query(`select public.admin_set_can_be_trainer($1, true)`, [coach.userId])
    })
    const log = await asUser(admin.userId, (tx) =>
      rows<{ admin_name: string; action: string; target_name: string; details: Record<string, unknown> }>(
        tx,
        `select admin_name, action, target_name, details from public.admin_actions_log(10) where admin_name = 'ModerationAdmin'`,
      ),
    )
    expect(log.map((l) => [l.action, l.target_name, l.details.allowed])).toEqual([
      ['set_can_be_trainer', 'ModerationCoach', true],
      ['set_can_be_trainer', 'ModerationCoach', false],
    ])
  })

  it('reports stuck, empty and suspicious workouts and look-alike clients', async () => {
    const [{ q }] = await asUser(admin.userId, (tx) =>
      rows<{
        q: {
          stuck: { id: string; trainer_name: string; done_sets: number }[]
          empty: { id: string }[]
          outliers: { workout_id: string; weight_kg: number; prev_best: number | null; reason: string; slug: string }[]
          similar_clients: { trainer_id: string; clients: { name: string }[] }[]
        }
      }>(tx, `select public.admin_data_quality() as q`),
    )
    expect(q.stuck.find((w) => w.id === stuckId)).toMatchObject({ trainer_name: 'ModerationCoach', done_sets: 0 })
    expect(q.empty.some((w) => w.id === emptyId)).toBe(true)
    expect(q.empty.some((w) => w.id === workoutId)).toBe(false)

    const squats = q.outliers.filter((o) => o.slug === 'back_squat' && [120, 350].includes(Number(o.weight_kg)))
    expect(squats.map((o) => [Number(o.weight_kg), o.reason, Number(o.prev_best)]).sort()).toEqual([
      [120, 'jump', 50],
      [350, 'heavy', 120],
    ])

    const group = q.similar_clients.find((g) => g.trainer_id === coach.userId)
    expect(group?.clients.map((c) => c.name.trim().toLowerCase().replace(/\s+/g, ' '))).toEqual(['іван петренко', 'іван петренко'])
  })
})

describe('deleting and blocking accounts', () => {
  let admin: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let coach2: { userId: string; athleteId: string }
  let client: { userId: string; athleteId: string }
  let member: { userId: string; athleteId: string }
  let blocked: { userId: string; athleteId: string }
  let soloOffline: string
  let sharedOffline: string
  let customId: string
  let clientWorkoutId: string
  let coach2TemplateId: string

  const finished = (athleteId: string, createdBy: string, title: string) =>
    rows<{ id: string }>(
      db,
      `insert into public.workouts (athlete_id, created_by, title, finished_at) values ($1, $2, $3, now()) returning id`,
      [athleteId, createdBy, title],
    ).then(([w]) => w.id)
  const useExercise = (workoutId: string, exerciseId: string) =>
    rows<{ id: string }>(db, `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`, [
      workoutId,
      exerciseId,
    ]).then(([we]) => db.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 0, 50, 10, now())`, [we.id]))

  beforeAll(async () => {
    admin = await createUser('AccountsAdmin')
    coach = await createUser('AccountsCoach')
    coach2 = await createUser('AccountsCoachTwo')
    client = await createUser('AccountsClient')
    member = await createUser('AccountsMember')
    blocked = await createUser('AccountsBlocked')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = any($1)`, [[coach.userId, coach2.userId]])

    await asUser(coach.userId, async (tx) => {
      ;[{ id: soloOffline }] = await rows<{ id: string }>(tx, `select public.create_offline_client('Тільки в коуча') as id`)
      ;[{ id: sharedOffline }] = await rows<{ id: string }>(tx, `select public.create_offline_client('Спільний') as id`)
      const [e] = await rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Коучева тяга', 'back', 'cable', $1) returning id`,
        [coach.userId],
      )
      customId = e.id
      await tx.query(`select public.save_template(null, 'Шаблон коуча', null, $1::jsonb)`, [JSON.stringify([{ exercise_id: customId }])])
    })
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2), ($3, $4), ($3, $5)`, [
      coach.userId,
      client.athleteId,
      coach2.userId,
      sharedOffline,
      member.athleteId,
    ])
    // Coach's own workout, the solo offline client's history, a session with the client, a package and a plan for them.
    await useExercise(await finished(coach.athleteId, coach.userId, 'Свій'), customId)
    await finished(soloOffline, coach.userId, 'Офлайн')
    await db.query(`insert into public.body_measurements (athlete_id, weight_kg) values ($1, 80)`, [soloOffline])
    clientWorkoutId = await finished(client.athleteId, coach.userId, 'З коучем')
    await useExercise(clientWorkoutId, customId)
    await db.query(`insert into public.memberships (athlete_id, kind, trainer_id, sessions_total) values ($1, 'trainer', $2, 10)`, [
      client.athleteId,
      coach.userId,
    ])
    await asUser(coach.userId, (tx) =>
      tx.query(`select public.save_plan(null, $1, 'План клієнта', null, 2, $2::jsonb)`, [
        client.athleteId,
        JSON.stringify([{ id: crypto.randomUUID(), name: 'A', rows: [{ id: crypto.randomUUID(), exercise_id: customId, cells: [] }] }]),
      ]),
    )
    // Coach two put the same exercise into their own template.
    coach2TemplateId = await asUser(coach2.userId, async (tx) => {
      const [t] = await rows<{ id: string }>(tx, `insert into public.templates (name) values ('Шаблон другого') returning id`)
      return t.id
    })
    await db.query(`insert into public.template_exercises (template_id, exercise_id, position) values ($1, $2, 0)`, [coach2TemplateId, customId])
    // The member trains with coach two.
    await finished(member.athleteId, member.userId, 'Сам')
    await finished(member.athleteId, coach2.userId, 'З другим')
  })

  it('keeps deletion and blocking RPCs for the right people', async () => {
    for (const sql of [
      `select public.admin_deletion_preview('${member.userId}')`,
      `select public.admin_delete_user('${member.userId}')`,
      `select public.admin_block_user('${member.userId}', 'x')`,
      `select public.admin_unblock_user('${member.userId}')`,
    ]) {
      await expect(asUser(coach.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        await tx.query(`select public.delete_my_account()`)
      }),
    ).rejects.toThrow(/permission denied/)
  })

  it("previews what deleting a trainer removes", async () => {
    const [{ p }] = await asUser(admin.userId, (tx) =>
      rows<{ p: Record<string, number> }>(tx, `select public.admin_deletion_preview($1) as p`, [coach.userId]),
    )
    expect(p).toMatchObject({
      workouts: 1,
      templates: 1,
      plans: 1,
      custom_exercises: 1,
      offline_clients: 1,
      offline_client_workouts: 1,
      clients_with_account: 1,
      packages_sold: 1,
      exercises_copied: 2,
    })
  })

  it('refuses to delete or block yourself or another admin', async () => {
    await asUser(admin.userId, async () => undefined)
    for (const [sql, err] of [
      [`select public.admin_delete_user('${admin.userId}')`, /their own account from the profile/],
      [`select public.admin_block_user('${admin.userId}', 'x')`, /cannot block themselves/],
    ] as const) {
      await expect(asUser(admin.userId, (tx) => tx.query(sql))).rejects.toThrow(err)
    }
    const other = await createUser('AccountsOtherAdmin')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [other.userId])
    await expect(asUser(admin.userId, (tx) => tx.query(`select public.admin_delete_user($1)`, [other.userId]))).rejects.toThrow(
      /admins cannot be deleted/,
    )
    await expect(asUser(admin.userId, (tx) => tx.query(`select public.admin_block_user($1, 'x')`, [other.userId]))).rejects.toThrow(
      /admins cannot be blocked/,
    )
  })

  it('stops the last admin from deleting their account', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`update public.profiles set is_admin = false where id <> $1`, [admin.userId])
        await tx.exec('set local role authenticated')
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [admin.userId])
        await tx.query(`select public.delete_my_account()`)
      }),
    ).rejects.toThrow(/last admin/)
    const [{ n }] = await rows<{ n: number }>(db, `select count(*)::int as n from public.profiles where is_admin`)
    expect(n).toBeGreaterThan(1)
  })

  it("deletes a trainer and everything only they had, without touching other people's history", async () => {
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_delete_user($1)`, [coach.userId]))

    expect(await rows(db, `select id from auth.users where id = $1`, [coach.userId])).toEqual([])
    expect(await rows(db, `select id from public.profiles where id = $1`, [coach.userId])).toEqual([])
    expect(await rows(db, `select id from public.athletes where id = any($1)`, [[coach.athleteId, soloOffline]])).toEqual([])
    expect(await rows(db, `select trainer_id from public.trainer_athletes where athlete_id = $1`, [sharedOffline])).toEqual([
      { trainer_id: coach2.userId },
    ])
    expect(await rows(db, `select id from public.exercises where id = $1`, [customId])).toEqual([])
    expect(await rows(db, `select id from public.plans where name = 'План клієнта'`)).toEqual([])
    expect(await rows(db, `select id from public.memberships where athlete_id = $1`, [client.athleteId])).toEqual([])

    // The client keeps the session, now with an exercise of their own under the same name.
    const [kept] = await rows<{ created_by: string | null; owner_id: string; name: string }>(
      db,
      `select w.created_by, e.owner_id, e.name from public.workouts w
       join public.workout_exercises we on we.workout_id = w.id join public.exercises e on e.id = we.exercise_id
       where w.id = $1`,
      [clientWorkoutId],
    )
    expect(kept).toEqual({ created_by: null, owner_id: client.userId, name: 'Коучева тяга' })
    // No ids of deleted profiles are left behind anywhere.
    const [{ dangling }] = await rows<{ dangling: number }>(
      db,
      `select (select count(*) from public.workouts where created_by is not null and created_by not in (select id from public.profiles))
            + (select count(*) from public.memberships where created_by is not null and created_by not in (select id from public.profiles))
            + (select count(*) from public.body_measurements where created_by is not null and created_by not in (select id from public.profiles))
            + (select count(*) from public.workout_exercises where feedback_by is not null and feedback_by not in (select id from public.profiles))
         as dangling`,
    )
    expect(Number(dangling)).toBe(0)
    const [tpl] = await rows<{ owner_id: string; name: string }>(
      db,
      `select e.owner_id, e.name from public.template_exercises te join public.exercises e on e.id = te.exercise_id where te.template_id = $1`,
      [coach2TemplateId],
    )
    expect(tpl).toEqual({ owner_id: coach2.userId, name: 'Коучева тяга' })

    const log = await asUser(admin.userId, (tx) =>
      rows<{ action: string; target_name: string | null; details: Record<string, unknown> }>(
        tx,
        `select action, target_name, details from public.admin_actions_log(5) where target_id = $1`,
        [coach.userId],
      ),
    )
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ action: 'delete_user', target_name: null })
    expect(JSON.stringify(log[0].details)).not.toContain('AccountsCoach')
    expect(log[0].details).toMatchObject({ was_trainer: true, offline_clients: 1 })
  })

  it('lets anyone delete their own account with all their workouts, including the trainer-logged ones', async () => {
    const [{ p }] = await asUser(member.userId, (tx) => rows<{ p: Record<string, number> }>(tx, `select public.deletion_preview() as p`))
    expect(p).toMatchObject({ workouts: 2, offline_clients: 0 })
    await asUser(member.userId, (tx) => tx.query(`select public.delete_my_account()`))
    expect(await rows(db, `select id from public.profiles where id = $1`, [member.userId])).toEqual([])
    expect(await rows(db, `select id from public.workouts where athlete_id = $1`, [member.athleteId])).toEqual([])
    expect(await rows(db, `select trainer_id from public.trainer_athletes where athlete_id = $1`, [member.athleteId])).toEqual([])
  })

  it('blocks with a reason only the person sees, and unblocks', async () => {
    await expect(
      asUser(admin.userId, (tx) => tx.query(`select public.admin_block_user($1, '   ')`, [blocked.userId])),
    ).rejects.toThrow(/reason is required/)
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_block_user($1, 'Спам у коментарях')`, [blocked.userId]))

    const [{ ban }] = await rows<{ ban: boolean }>(
      db,
      `select banned_until > now() + interval '99 years' as ban from auth.users where id = $1`,
      [blocked.userId],
    )
    expect(ban).toBe(true)
    await asUser(blocked.userId, async (tx) => {
      expect(await rows(tx, `select reason from public.account_blocks`)).toEqual([{ reason: 'Спам у коментарях' }])
    })
    await asUser(coach2.userId, async (tx) => {
      expect(await rows(tx, `select reason from public.account_blocks`)).toEqual([])
    })
    await expect(
      asUser(coach2.userId, (tx) => tx.query(`insert into public.account_blocks (user_id, reason) values ($1, 'x')`, [coach2.userId])),
    ).rejects.toThrow(/permission denied/)
    const users = await asUser(admin.userId, (tx) =>
      rows<{ id: string; block_reason: string | null }>(tx, `select id, block_reason from public.admin_users() where id = $1`, [blocked.userId]),
    )
    expect(users).toEqual([{ id: blocked.userId, block_reason: 'Спам у коментарях' }])

    await asUser(admin.userId, (tx) => tx.query(`select public.admin_unblock_user($1)`, [blocked.userId]))
    expect(await rows(db, `select banned_until from auth.users where id = $1`, [blocked.userId])).toEqual([{ banned_until: null }])
    expect(await rows(db, `select user_id from public.account_blocks where user_id = $1`, [blocked.userId])).toEqual([])
    const log = await asUser(admin.userId, (tx) =>
      rows<{ action: string; target_name: string }>(tx, `select action, target_name from public.admin_actions_log(10) where target_id = $1`, [
        blocked.userId,
      ]),
    )
    expect(log).toEqual([
      { action: 'unblock_user', target_name: 'AccountsBlocked' },
      { action: 'block_user', target_name: 'AccountsBlocked' },
    ])
  })
})

describe('trainer requests', () => {
  let admin: { userId: string; athleteId: string }
  let asker: { userId: string; athleteId: string }
  let other: { userId: string; athleteId: string }

  const requestsOf = (userId: string) =>
    rows<{ status: string; message: string | null; decline_reason: string | null }>(
      db,
      `select status, message, decline_reason from public.trainer_requests where user_id = $1 order by created_at, status`,
      [userId],
    )
  const pendingId = async (userId: string) =>
    (await rows<{ id: string }>(db, `select id from public.trainer_requests where user_id = $1 and status = 'pending'`, [userId]))[0]?.id

  beforeAll(async () => {
    admin = await createUser('RequestsAdmin')
    asker = await createUser('RequestsAsker')
    other = await createUser('RequestsOther')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
  })

  it('keeps request handling for admins and writes for the functions', async () => {
    for (const sql of [
      `select * from public.admin_trainer_requests()`,
      `select public.admin_decide_trainer_request(gen_random_uuid(), true)`,
      `select public.admin_badges()`,
    ]) {
      await expect(asUser(asker.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
    await expect(
      asUser(asker.userId, (tx) => tx.query(`insert into public.trainer_requests (user_id) values ($1)`, [asker.userId])),
    ).rejects.toThrow(/permission denied/)
  })

  it('takes one pending request at a time and lets the user cancel it', async () => {
    await asUser(asker.userId, (tx) => tx.query(`select public.request_trainer('  Працюю в залі Олімп 5 років  ')`))
    await expect(asUser(asker.userId, (tx) => tx.query(`select public.request_trainer(null)`))).rejects.toThrow(/already pending/)
    await asUser(asker.userId, (tx) => tx.query(`select public.cancel_trainer_request()`))
    await asUser(asker.userId, (tx) => tx.query(`select public.request_trainer(null)`))
    expect(await requestsOf(asker.userId)).toEqual([
      { status: 'cancelled', message: 'Працюю в залі Олімп 5 років', decline_reason: null },
      { status: 'pending', message: null, decline_reason: null },
    ])
    // Others don't see it.
    await asUser(other.userId, async (tx) => {
      expect(await rows(tx, `select id from public.trainer_requests`)).toEqual([])
    })
    const [{ b }] = await asUser(admin.userId, (tx) => rows<{ b: { trainer_requests: number } }>(tx, `select public.admin_badges() as b`))
    expect(b.trainer_requests).toBeGreaterThanOrEqual(1)
  })

  it('declines only with a reason, then makes the user wait 7 days', async () => {
    const id = await pendingId(asker.userId)
    await expect(
      asUser(admin.userId, (tx) => tx.query(`select public.admin_decide_trainer_request($1, false, '  ')`, [id])),
    ).rejects.toThrow(/reason is required/)
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_decide_trainer_request($1, false, 'Додай досвід і зал')`, [id]))
    await expect(
      asUser(admin.userId, (tx) => tx.query(`select public.admin_decide_trainer_request($1, true)`, [id])),
    ).rejects.toThrow(/already declined/)

    await asUser(asker.userId, async (tx) => {
      const [mine] = await rows(tx, `select status, decline_reason from public.trainer_requests where id = $1`, [id])
      expect(mine).toEqual({ status: 'declined', decline_reason: 'Додай досвід і зал' })
    })
    await expect(asUser(asker.userId, (tx) => tx.query(`select public.request_trainer('ще раз')`))).rejects.toThrow(/declined recently/)

    await db.query(`update public.trainer_requests set decided_at = now() - interval '8 days' where id = $1`, [id])
    await asUser(asker.userId, (tx) => tx.query(`select public.request_trainer('Тепер з досвідом')`))
  })

  it('approving grants the permission and is logged; then no more requests', async () => {
    const history = await asUser(admin.userId, (tx) =>
      rows<{ user_id: string; status: string }>(tx, `select user_id, status from public.admin_trainer_requests(true) where user_id = $1`, [asker.userId]),
    )
    expect(history.map((r) => r.status).sort()).toEqual(['cancelled', 'declined'])
    const pending = await asUser(admin.userId, (tx) =>
      rows<{ id: string; message: string; workouts_count: number }>(
        tx,
        `select id, message, workouts_count from public.admin_trainer_requests() where user_id = $1`,
        [asker.userId],
      ),
    )
    expect(pending).toEqual([{ id: await pendingId(asker.userId), message: 'Тепер з досвідом', workouts_count: 0 }])

    await asUser(admin.userId, (tx) => tx.query(`select public.admin_decide_trainer_request($1, true)`, [pending[0].id]))
    const [profile] = await rows(db, `select can_be_trainer, is_trainer from public.profiles where id = $1`, [asker.userId])
    expect(profile).toEqual({ can_be_trainer: true, is_trainer: false })
    await expect(asUser(asker.userId, (tx) => tx.query(`select public.request_trainer(null)`))).rejects.toThrow(/already allowed/)

    const log = await asUser(admin.userId, (tx) =>
      rows<{ action: string; target_name: string; details: Record<string, unknown> }>(
        tx,
        `select action, target_name, details from public.admin_actions_log(20) where target_id = $1`,
        [asker.userId],
      ),
    )
    expect(log.map((l) => [l.action, l.details.approved])).toEqual([
      ['trainer_request', true],
      ['trainer_request', false],
    ])
    expect(log[1].details.reason).toBe('Додай досвід і зал')
  })

  it('settles a pending request when the admin switches the permission on by hand', async () => {
    await asUser(other.userId, (tx) => tx.query(`select public.request_trainer(null)`))
    await asUser(admin.userId, (tx) => tx.query(`select public.admin_set_can_be_trainer($1, true)`, [other.userId]))
    expect((await requestsOf(other.userId)).map((r) => r.status)).toEqual(['approved'])
  })
})

describe('announcements', () => {
  let admin: { userId: string; athleteId: string }
  let trainerU: { userId: string; athleteId: string }
  let client: { userId: string; athleteId: string }
  let plain: { userId: string; athleteId: string }
  let english: { userId: string; athleteId: string }

  const save = (fields: Record<string, unknown>) =>
    asUser(admin.userId, async (tx) => {
      const f = {
        id: null,
        title: 'Оголошення',
        body: '',
        link_url: null,
        link_label: null,
        important: false,
        audience: 'all',
        users: [],
        trainer: null,
        lang: null,
        starts_at: null,
        ends_at: null,
        ...fields,
      }
      const [{ id }] = await rows<{ id: string }>(
        tx,
        `select public.admin_save_announcement(
           p_title => $1, p_body => $2, p_important => $3, p_audience => $4, p_id => $5, p_link_url => $6,
           p_link_label => $7, p_audience_users => $8::uuid[], p_audience_trainer => $9, p_lang => $10,
           p_starts_at => $11, p_ends_at => $12) as id`,
        [f.title, f.body, f.important, f.audience, f.id, f.link_url, f.link_label, f.users, f.trainer, f.lang, f.starts_at, f.ends_at],
      )
      return id
    })
  const mine = (userId: string) =>
    asUser(userId, (tx) => rows<{ id: string; title: string; seen: boolean }>(tx, `select id, title, seen from public.my_announcements()`))
  const audience = (args: [string, string[], string | null, string | null]) =>
    asUser(admin.userId, async (tx) => {
      const [{ n }] = await rows<{ n: number }>(tx, `select public.admin_announcement_audience($1, $2::uuid[], $3, $4) as n`, args)
      return n
    })

  beforeAll(async () => {
    admin = await createUser('AnnAdmin')
    trainerU = await createUser('AnnTrainer')
    client = await createUser('AnnClient')
    plain = await createUser('AnnPlain')
    english = await createUser('AnnEnglish')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [trainerU.userId])
    await db.query(`update public.profiles set locale = 'en' where id = $1`, [english.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainerU.userId, client.athleteId])
  })

  it('targets Russian-language users, who set the locale themselves', async () => {
    const russian = await createUser('AnnRussian')
    await asUser(russian.userId, (tx) => tx.query(`update public.profiles set locale = 'ru' where id = $1`, [russian.userId]))
    await expect(
      asUser(russian.userId, (tx) => tx.query(`update public.profiles set locale = 'pl' where id = $1`, [russian.userId])),
    ).rejects.toThrow(/profiles_locale_check/)

    const forRussian = await save({ title: 'Только по-русски', lang: 'ru' })
    expect((await mine(russian.userId)).map((a) => a.id)).toContain(forRussian)
    expect((await mine(english.userId)).map((a) => a.id)).not.toContain(forRussian)
    expect((await mine(plain.userId)).map((a) => a.id)).not.toContain(forRussian)
    expect(await audience(['all', [], null, 'ru'])).toBe(1)
    await expect(save({ title: 'Polski', lang: 'pl' })).rejects.toThrow(/announcements_lang_check/)
  })

  it('keeps announcements behind the functions', async () => {
    for (const sql of [
      `select * from public.admin_announcements()`,
      `select public.admin_announcement_audience('all')`,
      `select public.admin_delete_announcement(gen_random_uuid())`,
      `select public.admin_save_announcement('x', '', false, 'all')`,
    ]) {
      await expect(asUser(plain.userId, (tx) => tx.query(sql))).rejects.toThrow(/admins only/)
    }
    await expect(asUser(plain.userId, (tx) => tx.query(`select * from public.announcements`))).rejects.toThrow(/permission denied/)
    await expect(asUser(plain.userId, (tx) => tx.query(`select * from public.announcement_reads`))).rejects.toThrow(/permission denied/)
  })

  it('counts each kind of audience', async () => {
    const trainers = await audience(['trainers', [], null, null])
    const athletes = await audience(['athletes', [], null, null])
    const everyone = await audience(['all', [], null, null])
    expect(trainers + athletes).toBe(everyone)
    expect(await audience(['users', [plain.userId, english.userId], null, null])).toBe(2)
    expect(await audience(['trainer_clients', [], trainerU.userId, null])).toBe(1)
    expect(await audience(['users', [plain.userId, english.userId], null, 'en'])).toBe(1)
  })

  it('shows each announcement only to its audience and only within its window', async () => {
    const forTrainers = await save({ title: 'Тренерам', audience: 'trainers' })
    const forClients = await save({ title: 'Клієнтам Ann', audience: 'trainer_clients', trainer: trainerU.userId })
    const forPlain = await save({ title: 'Особисто', audience: 'users', users: [plain.userId] })
    const forEnglish = await save({ title: 'English only', lang: 'en' })
    const later = await save({ title: 'Завтра', starts_at: new Date(Date.now() + 86_400_000).toISOString() })
    const over = await save({
      title: 'Минуло',
      starts_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      ends_at: new Date(Date.now() - 86_400_000).toISOString(),
    })

    const ids = (list: { id: string }[]) => list.map((a) => a.id)
    const tIds = ids(await mine(trainerU.userId))
    const cIds = ids(await mine(client.userId))
    const pIds = ids(await mine(plain.userId))
    const eIds = ids(await mine(english.userId))
    expect(tIds).toContain(forTrainers)
    expect(cIds).not.toContain(forTrainers)
    expect(cIds).toContain(forClients)
    expect(pIds).not.toContain(forClients)
    expect(pIds).toContain(forPlain)
    expect(cIds).not.toContain(forPlain)
    expect(eIds).toContain(forEnglish)
    expect(pIds).not.toContain(forEnglish)
    for (const list of [tIds, cIds, pIds, eIds]) {
      expect(list).not.toContain(later)
      expect(list).not.toContain(over)
    }
  })

  it('lets people dismiss regular announcements but not important ones, and counts views', async () => {
    const regular = await save({ title: 'Звичайне', audience: 'users', users: [plain.userId, client.userId] })
    const important = await save({ title: 'Техроботи', important: true, audience: 'users', users: [plain.userId, client.userId] })

    await asUser(plain.userId, (tx) => tx.query(`select public.mark_announcements_seen($1::uuid[])`, [[regular, important]]))
    await asUser(plain.userId, (tx) => tx.query(`select public.dismiss_announcement($1)`, [regular]))
    await expect(asUser(plain.userId, (tx) => tx.query(`select public.dismiss_announcement($1)`, [important]))).rejects.toThrow(
      /important announcements stay/,
    )
    // Someone outside the audience can't touch it.
    await expect(asUser(english.userId, (tx) => tx.query(`select public.dismiss_announcement($1)`, [regular]))).rejects.toThrow(
      /not found/,
    )
    await asUser(english.userId, (tx) => tx.query(`select public.mark_announcements_seen($1::uuid[])`, [[regular]]))

    const list = await mine(plain.userId)
    expect(list.map((a) => a.id)).not.toContain(regular)
    expect(list.find((a) => a.id === important)).toMatchObject({ seen: true })
    expect(list.findIndex((a) => a.id === important)).toBe(0)

    const stats = await asUser(admin.userId, (tx) =>
      rows<{ id: string; audience_size: number; seen: number; dismissed: number }>(
        tx,
        `select id, audience_size, seen, dismissed from public.admin_announcements() where id = any($1)`,
        [[regular, important]],
      ),
    )
    expect(stats.find((s) => s.id === regular)).toMatchObject({ audience_size: 2, seen: 1, dismissed: 1 })
    expect(stats.find((s) => s.id === important)).toMatchObject({ audience_size: 2, seen: 1, dismissed: 0 })
  })

  it('accepts only https or in-app links and keeps saved fields consistent', async () => {
    await expect(save({ link_url: '//evil.example', link_label: 'x' })).rejects.toThrow(/check/)
    await expect(save({ link_url: 'javascript:alert(1)', link_label: 'x' })).rejects.toThrow(/check/)
    const id = await save({ title: 'З посиланням', link_url: '/profile', link_label: '', audience: 'users', users: [plain.userId] })
    // An empty label falls back to the link itself; switching audience clears the old list.
    await save({ id, title: 'З посиланням', link_url: '/profile', link_label: '', audience: 'all' })
    const [row] = await rows(db, `select link_url, link_label, audience, audience_users from public.announcements where id = $1`, [id])
    expect(row).toEqual({ link_url: '/profile', link_label: '/profile', audience: 'all', audience_users: [] })

    await asUser(admin.userId, (tx) => tx.query(`select public.admin_delete_announcement($1)`, [id]))
    expect(await rows(db, `select id from public.announcements where id = $1`, [id])).toEqual([])
  })
})

describe('achievements', () => {
  let athlete: { userId: string; athleteId: string }
  let coach: { userId: string; athleteId: string }
  let stranger: { userId: string; athleteId: string }
  const slugIds = new Map<string, string>()

  type SetSpec = [slug: string, weightKg: number, reps: number]
  type Earned = { tier: number; earned_at: string; workout_id: string | null; seen: boolean }
  type Achievement = { id: string; category: string; tiers: number[]; hidden: boolean; value: number | null; earned: Earned[] }

  /** Logs a finished workout through the normal tables (the finish fires the achievements trigger). */
  const logWorkout = (userId: string, athleteId: string, startedAt: string, sets: SetSpec[], minutes = 60) =>
    asUser(userId, async (tx) => {
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, started_at) values ($1, 'Тренування', $2) returning id`,
        [athleteId, startedAt],
      )
      for (const [i, [slug, weight, reps]] of sets.entries()) {
        const [we] = await rows<{ id: string }>(
          tx,
          `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, $3) returning id`,
          [w.id, slugIds.get(slug), i],
        )
        await tx.query(
          `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 1, $2, $3, $4)`,
          [we.id, weight, reps, startedAt],
        )
      }
      await tx.query(`update public.workouts set finished_at = started_at + make_interval(mins => $2) where id = $1`, [w.id, minutes])
      return w.id
    })

  const list = async (userId: string, athleteId: string) => {
    const all = await asUser(userId, (tx) =>
      rows<Achievement>(tx, `select id, category, tiers::float8[] as tiers, hidden, value::float8 as value, earned from public.get_achievements($1)`, [
        athleteId,
      ]),
    )
    return new Map(all.map((a) => [a.id, a]))
  }

  beforeAll(async () => {
    athlete = await createUser('AchAthlete')
    coach = await createUser('AchCoach')
    stranger = await createUser('AchStranger')
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coach.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [coach.userId, athlete.athleteId])
    await db.query(`update public.profiles set timezone = 'Europe/Kyiv' where id = $1`, [athlete.userId])
    for (const r of await rows<{ slug: string; id: string }>(db, `select slug, id from public.exercises where slug is not null`)) {
      slugIds.set(r.slug, r.id)
    }
  })

  it('keeps achievements behind the functions', async () => {
    for (const sql of [
      `select * from public.achievements`,
      `select * from public.athlete_achievements`,
      `insert into public.athlete_achievements (athlete_id, achievement_id, tier) values ('${athlete.athleteId}', 'workouts', 5)`,
    ]) {
      await expect(asUser(athlete.userId, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/)
    }
    await expect(
      asUser(athlete.userId, (tx) => tx.query(`select private.evaluate_achievements($1)`, [athlete.athleteId])),
    ).rejects.toThrow(/permission denied/)
    await expect(asUser(stranger.userId, (tx) => tx.query(`select * from public.get_achievements($1)`, [athlete.athleteId]))).rejects.toThrow(
      /athlete not found/,
    )
  })

  it('awards levels when a workout is finished, dated to that workout', async () => {
    const first = await logWorkout(athlete.userId, athlete.athleteId, '2026-10-05T08:00:00Z', [['barbell_bench_press', 60, 5]])
    let a = await list(athlete.userId, athlete.athleteId)
    expect(a.get('first_workout')!.earned).toMatchObject([{ tier: 1, workout_id: first, seen: false }])
    expect(a.get('plates_bench')!.earned.map((e) => e.tier)).toEqual([1])
    // The first time an exercise is logged is not a record.
    expect(a.get('first_pr')!.earned).toEqual([])

    const second = await logWorkout(athlete.userId, athlete.athleteId, '2026-10-07T08:00:00Z', [['barbell_bench_press', 62.5, 5]])
    a = await list(athlete.userId, athlete.athleteId)
    expect(a.get('first_pr')!.earned).toMatchObject([{ tier: 1, workout_id: second }])
    expect(a.get('first_workout')!.earned[0].workout_id).toBe(first)
    expect(a.get('plates_bench')!.value).toBe(62.5)
    expect(a.get('workouts')).toMatchObject({ value: 2, tiers: [10, 50, 100, 500, 1000], earned: [] })
  })

  it('counts weekly streaks, perfect weeks and hours in the person’s time zone', async () => {
    // 04:30 UTC is 07:30 in Kyiv in summer time and 06:30 in winter: only the winter one is "early".
    await logWorkout(athlete.userId, athlete.athleteId, '2026-10-12T04:30:00Z', [['back_squat', 100, 5]])
    await logWorkout(athlete.userId, athlete.athleteId, '2026-10-14T08:00:00Z', [['back_squat', 100, 5]])
    await logWorkout(athlete.userId, athlete.athleteId, '2026-10-21T08:00:00Z', [['back_squat', 100, 5]])
    await logWorkout(athlete.userId, athlete.athleteId, '2026-11-02T04:30:00Z', [['deadlift', 140, 3]])
    const a = await list(athlete.userId, athlete.athleteId)
    // weeks of Oct 5, 12, 19 and Nov 2: the gap breaks the run at 3
    expect(a.get('weekly_streak')).toMatchObject({ value: 3, earned: [] })
    expect(a.get('perfect_week')).toMatchObject({ value: 0 })
    expect(a.get('early_bird')!.value).toBe(1)
    expect(a.get('plates_squat')!.earned.map((e) => e.tier)).toEqual([1])
    expect(a.get('plates_deadlift')!.earned.map((e) => e.tier)).toEqual([1, 2])
    expect(a.get('sbd_total')!.value).toBeCloseTo(62.5 * (1 + 5 / 30) + 100 * (1 + 5 / 30) + 140 * (1 + 3 / 30), 0)

    await logWorkout(athlete.userId, athlete.athleteId, '2026-10-27T08:00:00Z', [['back_squat', 100, 5]])
    expect((await list(athlete.userId, athlete.athleteId)).get('weekly_streak')).toMatchObject({ value: 5, earned: [{ tier: 1 }] })
  })

  it('hides secret achievements until they are earned', async () => {
    let a = await list(athlete.userId, athlete.athleteId)
    expect(a.get('midnight')).toMatchObject({ hidden: true, value: null, earned: [] })
    // 21:30 UTC = 23:30 in Kyiv, finished an hour later
    await logWorkout(athlete.userId, athlete.athleteId, '2026-11-03T21:30:00Z', [['push_up', 0, 20]])
    a = await list(athlete.userId, athlete.athleteId)
    expect(a.get('midnight')).toMatchObject({ value: 1, earned: [{ tier: 1 }] })
    expect(a.get('push_ups')!.value).toBe(20)
  })

  it('completes the profile with sex, height and a weigh-in, and checks lifts against body weight', async () => {
    await asUser(athlete.userId, (tx) => tx.query(`update public.profiles set sex = 'female', height_cm = 168 where id = $1`, [athlete.userId]))
    expect((await list(athlete.userId, athlete.athleteId)).get('profile_complete')!.earned).toEqual([])
    await asUser(athlete.userId, (tx) =>
      tx.query(`insert into public.body_measurements (athlete_id, measured_at, weight_kg) values ($1, '2026-10-01', 62)`, [athlete.athleteId]),
    )
    const a = await list(athlete.userId, athlete.athleteId)
    expect(a.get('profile_complete')!.earned).toMatchObject([{ tier: 1, workout_id: null }])
    // bench 62.5 ≥ 1×62, squat 100 ≥ 1.5×62, deadlift 140 ≥ 2×62
    expect(a.get('bodyweight')!.value).toBe(3)
    await expect(
      asUser(athlete.userId, (tx) => tx.query(`update public.profiles set sex = 'other' where id = $1`, [athlete.userId])),
    ).rejects.toThrow(/check/)
    await expect(
      asUser(athlete.userId, (tx) => tx.query(`update public.profiles set timezone = 'UTC' where id = $1`, [athlete.userId])),
    ).rejects.toThrow(/permission denied/)
  })

  it('remembers the time zone the app reports, ignoring unknown names', async () => {
    await asUser(stranger.userId, (tx) => tx.query(`select public.touch_activity('Europe/Warsaw')`))
    await asUser(stranger.userId, (tx) => tx.query(`select public.touch_activity('Not/AZone')`))
    const [p] = await rows(db, `select timezone from public.profiles where id = $1`, [stranger.userId])
    expect(p).toEqual({ timezone: 'Europe/Warsaw' })
  })

  it('awards creating a custom exercise', async () => {
    await asUser(stranger.userId, (tx) =>
      tx.query(`insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Моя тяга', 'back', 'cable', $1)`, [
        stranger.userId,
      ]),
    )
    expect((await list(stranger.userId, stranger.athleteId)).get('custom_exercise')!.earned).toHaveLength(1)
  })

  it('shows a client’s achievements to their trainer, but only the client marks them seen', async () => {
    const viaCoach = await list(coach.userId, athlete.athleteId)
    expect(viaCoach.get('first_workout')!.earned).toHaveLength(1)
    const [{ n: byCoach }] = await asUser(coach.userId, (tx) =>
      rows<{ n: number }>(tx, `select public.mark_achievements_seen($1) as n`, [athlete.athleteId]),
    )
    expect(byCoach).toBe(0)
    const [{ n: bySelf }] = await asUser(athlete.userId, (tx) =>
      rows<{ n: number }>(tx, `select public.mark_achievements_seen($1) as n`, [athlete.athleteId]),
    )
    expect(bySelf).toBeGreaterThan(0)
    const after = await list(athlete.userId, athlete.athleteId)
    expect([...after.values()].flatMap((x) => x.earned).every((e) => e.seen)).toBe(true)
  })

  it('counts clients’ workouts towards the trainer’s mentor progress', async () => {
    const a = await list(coach.userId, coach.athleteId)
    // every workout the client logged so far (8), none of the trainer's own
    expect(a.get('mentor')!.value).toBe(8)
  })

  it('backfills existing history with the original dates, already seen', async () => {
    const original = await list(athlete.userId, athlete.athleteId)
    await db.query(`delete from public.athlete_achievements where athlete_id = $1`, [athlete.athleteId])
    // the same loop the migration runs over existing workouts
    await db.query(
      `select private.evaluate_achievements(w.athlete_id, w.id, true)
       from (select athlete_id, id from public.workouts where athlete_id = $1 and finished_at is not null order by started_at, id) w`,
      [athlete.athleteId],
    )
    await db.query(`select private.evaluate_achievements($1, null, true)`, [athlete.athleteId])
    const again = await list(athlete.userId, athlete.athleteId)
    for (const id of ['first_workout', 'first_pr', 'plates_deadlift', 'weekly_streak', 'midnight']) {
      expect(again.get(id)!.earned.map(({ tier, workout_id }) => ({ tier, workout_id }))).toEqual(
        original.get(id)!.earned.map(({ tier, workout_id }) => ({ tier, workout_id })),
      )
    }
    expect([...again.values()].flatMap((x) => x.earned).every((e) => e.seen)).toBe(true)
  })

  it('never takes a level back when the workout is deleted', async () => {
    const before = (await list(athlete.userId, athlete.athleteId)).get('first_workout')!.earned[0]
    await asUser(athlete.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [before.workout_id]))
    const after = (await list(athlete.userId, athlete.athleteId)).get('first_workout')!.earned
    expect(after).toMatchObject([{ tier: 1, workout_id: null, earned_at: before.earned_at }])
  })

  it('moves achievements along when offline clients are merged, quietly', async () => {
    const asCoach = <T,>(fn: (tx: Transaction) => Promise<T>) => asUser(coach.userId, fn)
    const from = await asCoach(async (tx) => (await rows<{ id: string }>(tx, `select public.create_offline_client('Злиття А') as id`))[0].id)
    const into = await asCoach(async (tx) => (await rows<{ id: string }>(tx, `select public.create_offline_client('Злиття Б') as id`))[0].id)
    await logWorkout(coach.userId, from, '2026-11-10T09:00:00Z', [['barbell_bench_press', 100, 1]])
    await asCoach((tx) => tx.query(`select public.merge_clients($1, $2)`, [from, into]))
    const a = await list(coach.userId, into)
    expect(a.get('first_workout')!.earned).toMatchObject([{ tier: 1 }])
    expect(a.get('plates_bench')!.earned.map((e) => e.tier)).toEqual([1, 2])
    expect([...a.values()].flatMap((x) => x.earned).every((e) => e.seen)).toBe(true)
  })
})

describe('leaderboards', () => {
  type Person = { userId: string; athleteId: string }
  let alex: Person // male, 180 cm, born 1990, 82 kg, takes part
  let bella: Person // female, 165 cm, born 2000, 60 kg, takes part
  let hidden: Person // strong, but didn't opt in
  let banned: Person // took part, then got blocked
  let coachL: Person // trainer of alex
  let solo: Person // takes part, no trainer
  let squatId: string
  let customId: string

  type Row = { place: number; display_name: string; value: number; is_me: boolean; total: number }

  const log = (who: Person, startedAt: string, sets: [exerciseId: string, weightKg: number, reps: number][]) =>
    asUser(who.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, started_at) values ($1, 'Тренування', $2) returning id`,
        [who.athleteId, startedAt],
      )
      for (const [i, [exerciseId, weight, reps]] of sets.entries()) {
        const [we] = await rows<{ id: string }>(
          tx,
          `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, $3) returning id`,
          [w.id, exerciseId, i],
        )
        await tx.query(
          `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 1, $2, $3, $4)`,
          [we.id, weight, reps, startedAt],
        )
      }
      await tx.query(`update public.workouts set finished_at = started_at + interval '1 hour' where id = $1`, [w.id])
    })

  const board = (who: Person, args: Record<string, unknown>) =>
    asUser(who.userId, (tx) => {
      const call = Object.keys(args)
        .map((name, i) => `${name} => $${i + 1}`)
        .join(', ')
      return rows<Row>(tx, `select place, display_name, value::float8 as value, is_me, total from public.leaderboard(${call})`, Object.values(args))
    })
  const names = (list: Row[]) => list.map((r) => r.display_name)

  beforeAll(async () => {
    alex = await createUser('LbAlex')
    bella = await createUser('LbBella')
    hidden = await createUser('LbHidden')
    banned = await createUser('LbBanned')
    coachL = await createUser('LbCoach')
    solo = await createUser('LbSolo')
    const [squat] = await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`)
    squatId = squat.id
    const [custom] = await rows<{ id: string }>(
      db,
      `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Мій жим', 'chest', 'machine', $1) returning id`,
      [alex.userId],
    )
    customId = custom.id
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [coachL.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [coachL.userId, alex.athleteId])

    const profile = `update public.profiles set leaderboard_opt_in = $2, sex = $3, height_cm = $4, birth_year = $5 where id = $1`
    await asUser(alex.userId, (tx) => tx.query(profile, [alex.userId, true, 'male', 180, 1990]))
    await asUser(bella.userId, (tx) => tx.query(profile, [bella.userId, true, 'female', 165, 2000]))
    await asUser(hidden.userId, (tx) => tx.query(profile, [hidden.userId, false, 'male', 190, 1985]))
    await asUser(banned.userId, (tx) => tx.query(profile, [banned.userId, true, 'male', 175, 1992]))
    await asUser(coachL.userId, (tx) => tx.query(profile, [coachL.userId, true, 'female', 170, 1988]))
    await asUser(solo.userId, (tx) => tx.query(profile, [solo.userId, true, 'male', 172, 1960]))
    const weigh = `insert into public.body_measurements (athlete_id, measured_at, weight_kg) values ($1, '2026-01-01', $2)`
    await asUser(alex.userId, (tx) => tx.query(weigh, [alex.athleteId, 82]))
    await asUser(bella.userId, (tx) => tx.query(weigh, [bella.athleteId, 60]))

    await log(alex, '2026-02-01T09:00:00Z', [
      [benchId, 100, 5],
      [squatId, 120, 5],
      [customId, 200, 10],
    ])
    await log(bella, '2026-02-02T09:00:00Z', [[benchId, 60, 5]])
    await log(hidden, '2026-02-03T09:00:00Z', [[benchId, 150, 5]])
    await log(banned, '2026-02-03T09:00:00Z', [[benchId, 140, 5]])
    await log(coachL, '2026-02-04T09:00:00Z', [[benchId, 50, 8]])
    await log(solo, '2026-02-04T09:00:00Z', [[benchId, 80, 3]])
    await db.query(`insert into public.account_blocks (user_id, reason) values ($1, 'спам')`, [banned.userId])
  })

  it('needs a known metric, period and scope, and a catalog exercise', async () => {
    await expect(board(alex, { p_metric: 'speed' })).rejects.toThrow(/unknown metric/)
    await expect(board(alex, { p_metric: 'volume', p_period: 'decade' })).rejects.toThrow(/unknown period/)
    await expect(board(alex, { p_metric: 'volume', p_scope: 'gym' })).rejects.toThrow(/unknown scope/)
    await expect(board(alex, { p_metric: 'e1rm' })).rejects.toThrow(/catalog/)
    await expect(board(alex, { p_metric: 'e1rm', p_exercise: customId })).rejects.toThrow(/catalog/)
    await expect(asUser(alex.userId, (tx) => tx.query(`select private.weight_class('male', 80)`))).rejects.toThrow(/permission denied/)
    // nobody switches the opt-in for someone else
    const other = await asUser(alex.userId, (tx) =>
      tx.query(`update public.profiles set leaderboard_opt_in = false where id = $1`, [bella.userId]),
    )
    expect(other.affectedRows).toBe(0)
  })

  it('ranks only people who opted in and are not blocked, and marks the caller', async () => {
    const asHidden = await board(hidden, { p_metric: 'e1rm', p_exercise: benchId })
    expect(names(asHidden)).toEqual(['LbAlex', 'LbSolo', 'LbBella', 'LbCoach'])
    expect(asHidden.every((r) => !r.is_me)).toBe(true)
    expect(asHidden[0]).toMatchObject({ place: 1, value: 116.7, total: 4 })

    const asBella = await board(bella, { p_metric: 'e1rm', p_exercise: benchId })
    expect(asBella.find((r) => r.is_me)).toMatchObject({ display_name: 'LbBella', place: 3 })
  })

  it('keeps the caller’s row below the top and shares places on ties', async () => {
    const top1 = await board(bella, { p_metric: 'e1rm', p_exercise: benchId, p_limit: 1 })
    expect(top1.map((r) => [r.display_name, r.place, r.is_me])).toEqual([
      ['LbAlex', 1, false],
      ['LbBella', 3, true],
    ])
    // one workout each: everyone shares first place
    const workouts = await board(alex, { p_metric: 'workouts' })
    expect(new Set(workouts.map((r) => r.place))).toEqual(new Set([1]))
  })

  it('filters by sex, weight class, height and age group', async () => {
    const e1rm = { p_metric: 'e1rm', p_exercise: benchId }
    expect(names(await board(alex, { ...e1rm, p_sex: 'male' }))).toEqual(['LbAlex', 'LbSolo'])
    expect(names(await board(alex, { ...e1rm, p_sex: 'male', p_weight_class: 'm83' }))).toEqual(['LbAlex'])
    expect(names(await board(alex, { ...e1rm, p_sex: 'female', p_weight_class: 'f63' }))).toEqual(['LbBella'])
    // without a sex filter the classes are 10 kg steps
    expect(names(await board(alex, { ...e1rm, p_weight_class: 'w80' }))).toEqual(['LbAlex'])
    expect(names(await board(alex, { ...e1rm, p_height: 'h175' }))).toEqual(['LbAlex'])
    expect(names(await board(alex, { ...e1rm, p_age: 'a55+' }))).toEqual(['LbSolo'])
  })

  it('compares strength to body weight, only for people who weighed in', async () => {
    const list = await board(alex, { p_metric: 'relative', p_exercise: benchId })
    // 116.7 / 82 and 70 / 60
    expect(list.map((r) => [r.display_name, r.value])).toEqual([
      ['LbAlex', 1.42],
      ['LbBella', 1.17],
    ])
  })

  it('limits the board to the caller’s trainer group', async () => {
    const group = { p_metric: 'e1rm', p_exercise: benchId, p_scope: 'trainer' }
    expect(names(await board(alex, group))).toEqual(['LbAlex', 'LbCoach'])
    expect(names(await board(coachL, group))).toEqual(['LbAlex', 'LbCoach'])
    expect(names(await board(solo, group))).toEqual(['LbSolo'])
  })

  it('ignores implausible sets and counts the period in the caller’s time zone', async () => {
    const now = new Date().toISOString()
    // bench: more than double the previous best; squat: over the 300 kg limit
    await log(alex, now, [
      [benchId, 250, 1],
      [squatId, 350, 1],
      [squatId, 130, 3],
    ])
    const heaviest = await board(alex, { p_metric: 'weight', p_exercise: benchId })
    expect(heaviest[0]).toMatchObject({ display_name: 'LbAlex', value: 100 })

    // only today's workout, without the dropped sets: 130 × 3
    const week = await board(alex, { p_metric: 'volume', p_period: 'week', p_tz: 'Europe/Kyiv' })
    expect(week.map((r) => [r.display_name, r.value])).toEqual([['LbAlex', 390]])
    const squatAllTime = await board(alex, { p_metric: 'volume', p_exercise: squatId })
    expect(squatAllTime[0].value).toBe(120 * 5 + 130 * 3)
  })
})

describe('seasonal achievements', () => {
  let person: { userId: string; athleteId: string }

  const log = (startedAt: string) =>
    asUser(person.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, started_at) values ($1, 'Тренування', $2) returning id`,
        [person.athleteId, startedAt],
      )
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      await tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 1, 40, 10, $2)`,
        [we.id, startedAt],
      )
      await tx.query(`update public.workouts set finished_at = started_at + interval '1 hour' where id = $1`, [w.id])
      return w.id
    })

  const seasonal = async () => {
    const list = await asUser(person.userId, (tx) =>
      rows<{ id: string; category: string; value: number; earned: { tier: number; workout_id: string }[] }>(
        tx,
        `select id, category, value::float8 as value, earned from public.get_achievements($1) where category = 'seasonal'`,
        [person.athleteId],
      ),
    )
    return new Map(list.map((a) => [a.id, a]))
  }

  beforeAll(async () => {
    person = await createUser('Seasonal')
    await db.query(`update public.profiles set timezone = 'Europe/Kyiv' where id = $1`, [person.userId])
  })

  it('counts New Year and Independence Day workouts by local date, once per year', async () => {
    expect([...(await seasonal()).keys()]).toEqual(['new_year', 'independence_day'])

    // 22:30 UTC on Dec 31 is already Jan 1 in Kyiv
    const first = await log('2025-12-31T22:30:00Z')
    await log('2026-01-03T10:00:00Z') // same year again: still one
    // 22:30 UTC on Jan 7 is Jan 8 in Kyiv: too late
    await log('2027-01-07T22:30:00Z')
    let s = await seasonal()
    expect(s.get('new_year')).toMatchObject({ value: 1, earned: [{ tier: 1, workout_id: first }] })

    await log('2027-01-01T09:00:00Z')
    await log('2026-08-24T05:00:00Z')
    await log('2026-08-25T09:00:00Z')
    s = await seasonal()
    expect(s.get('new_year')!.value).toBe(2)
    expect(s.get('new_year')!.earned.map((e) => e.tier)).toEqual([1])
    expect(s.get('independence_day')).toMatchObject({ value: 1, earned: [{ tier: 1 }] })
  })
})

describe('streak pause', () => {
  let me: { userId: string; athleteId: string }
  let outsider: { userId: string; athleteId: string }

  // Dates in UTC (the person's time zone below), relative to this week's Monday.
  const DAY = 86_400_000
  const now = new Date()
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const monday = todayUtc - ((new Date(todayUtc).getUTCDay() + 6) % 7) * DAY
  const day = (fromMonday: number) => new Date(monday + fromMonday * DAY).toISOString().slice(0, 10)
  const today = new Date(todayUtc).toISOString().slice(0, 10)

  type Status = {
    current: number
    best: number
    this_week: boolean
    paused_now: boolean
    pause: { id: string; starts_on: string; ends_on: string; reason: string } | null
  }
  const status = async () => {
    const [{ s }] = await asUser(me.userId, (tx) => rows<{ s: Status }>(tx, `select public.streak_status($1) as s`, [me.athleteId]))
    return s
  }
  const pause = (from: string, to: string, who = me) =>
    asUser(who.userId, async (tx) => {
      const [{ id }] = await rows<{ id: string }>(tx, `select public.start_streak_pause($1, $2, $3, 'injury') as id`, [
        me.athleteId,
        from,
        to,
      ])
      return id
    })
  const train = (date: string) =>
    asUser(me.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(
        tx,
        `insert into public.workouts (athlete_id, title, started_at) values ($1, 'Тренування', $2) returning id`,
        [me.athleteId, `${date}T09:00:00Z`],
      )
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      await tx.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 1, 40, 10, now())`, [
        we.id,
      ])
      await tx.query(`update public.workouts set finished_at = started_at + interval '1 hour' where id = $1`, [w.id])
    })

  beforeAll(async () => {
    me = await createUser('Pauser')
    outsider = await createUser('PauseOutsider')
    await db.query(`update public.profiles set timezone = 'UTC' where id = $1`, [me.userId])
    // trained three and two weeks ago, nothing last week
    await train(day(-21))
    await train(day(-14))
  })

  it('keeps pauses behind the functions and for the person or their trainer only', async () => {
    await expect(asUser(me.userId, (tx) => tx.query(`select * from public.streak_pauses`))).rejects.toThrow(/permission denied/)
    await expect(pause(day(-5), day(-3), outsider)).rejects.toThrow(/athlete not found/)
    await expect(asUser(outsider.userId, (tx) => tx.query(`select public.streak_status($1)`, [me.athleteId]))).rejects.toThrow(
      /athlete not found/,
    )
  })

  it('breaks the streak over an empty week, and a pause bridges it', async () => {
    expect(await status()).toMatchObject({ current: 0, best: 2, this_week: false, pause: null })

    await pause(day(-5), day(-3))
    expect(await status()).toMatchObject({ current: 2, best: 2, this_week: false, paused_now: false })

    await train(today)
    expect(await status()).toMatchObject({ current: 3, best: 3, this_week: true })
    const [weekly] = await asUser(me.userId, (tx) =>
      rows<{ value: number }>(tx, `select value::float8 as value from public.get_achievements($1) where id = 'weekly_streak'`, [me.athleteId]),
    )
    expect(weekly.value).toBe(3)
  })

  it('allows up to 90 days, from two weeks back, without overlaps', async () => {
    await expect(pause(day(-30), day(-28))).rejects.toThrow(/out of range/)
    await expect(pause(today, new Date(todayUtc + 90 * DAY).toISOString().slice(0, 10))).rejects.toThrow(/out of range/)
    await expect(pause(day(-4), day(1))).rejects.toThrow(/overlaps/)
  })

  it('ends an active pause today and drops one that has not started', async () => {
    const active = await pause(today, new Date(todayUtc + 10 * DAY).toISOString().slice(0, 10))
    expect(await status()).toMatchObject({ paused_now: true, pause: { id: active, starts_on: today } })
    await asUser(me.userId, (tx) => tx.query(`select public.end_streak_pause($1)`, [active]))
    expect((await status()).pause).toMatchObject({ id: active, ends_on: today })

    const later = new Date(todayUtc + 20 * DAY).toISOString().slice(0, 10)
    const planned = await pause(later, new Date(todayUtc + 25 * DAY).toISOString().slice(0, 10))
    await asUser(me.userId, (tx) => tx.query(`select public.end_streak_pause($1)`, [planned]))
    const [{ n }] = await rows<{ n: number }>(db, `select count(*)::int as n from public.streak_pauses where id = $1`, [planned])
    expect(n).toBe(0)
    await expect(asUser(outsider.userId, (tx) => tx.query(`select public.end_streak_pause($1)`, [active]))).rejects.toThrow(
      /pause not found/,
    )
  })
})

describe('favorite exercises', () => {
  let me: { userId: string; athleteId: string }
  let stranger: { userId: string; athleteId: string }
  let strangersExercise: string
  let myExercise: string

  const star = (who: { userId: string }, exerciseId: string, userId = who.userId) =>
    asUser(who.userId, (tx) =>
      tx.query(`insert into public.favorite_exercises (user_id, exercise_id) values ($1, $2) on conflict do nothing`, [userId, exerciseId]),
    )
  const starred = (who: { userId: string }) =>
    asUser(who.userId, async (tx) =>
      (await rows<{ exercise_id: string }>(tx, `select exercise_id from public.favorite_exercises order by exercise_id`)).map(
        (r) => r.exercise_id,
      ),
    )

  beforeAll(async () => {
    me = await createUser('Starrer')
    stranger = await createUser('StarStranger')
    const [mine] = await asUser(me.userId, (tx) =>
      rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Моя тяга', 'back', 'machine', $1) returning id`,
        [me.userId],
      ),
    )
    myExercise = mine.id
    const [theirs] = await asUser(stranger.userId, (tx) =>
      rows<{ id: string }>(
        tx,
        `insert into public.exercises (name, muscle_group, equipment, owner_id) values ('Чужа тяга', 'back', 'machine', $1) returning id`,
        [stranger.userId],
      ),
    )
    strangersExercise = theirs.id
  })

  it('stars catalog and own exercises, once each, seen only by the person', async () => {
    await star(me, benchId)
    await star(me, benchId)
    await star(me, myExercise)
    expect(await starred(me)).toEqual([benchId, myExercise].sort())
    expect(await starred(stranger)).toEqual([])
  })

  it('refuses stars for someone else or on exercises the person cannot see', async () => {
    await expect(star(stranger, benchId, me.userId)).rejects.toThrow(/row-level security/)
    await expect(star(me, strangersExercise)).rejects.toThrow(/row-level security/)
    await expect(asUser(me.userId, (tx) => tx.query(`update public.favorite_exercises set created_at = now()`))).rejects.toThrow(
      /permission denied/,
    )
  })

  it('unstars, and drops stars with the exercise', async () => {
    await asUser(stranger.userId, (tx) => tx.query(`delete from public.favorite_exercises where exercise_id = $1`, [benchId]))
    expect(await starred(me)).toContain(benchId)
    await asUser(me.userId, (tx) => tx.query(`delete from public.favorite_exercises where exercise_id = $1`, [benchId]))
    expect(await starred(me)).toEqual([myExercise])
    await asUser(me.userId, (tx) => tx.query(`delete from public.exercises where id = $1`, [myExercise]))
    expect(await starred(me)).toEqual([])
  })
})

describe('template examples', () => {
  it('every ready-made program saves and starts for a regular user', async () => {
    const me = await createUser('Iryna')
    const idBySlug = new Map(
      (await rows<{ slug: string; id: string }>(db, `select slug, id from public.exercises where slug is not null`)).map((r) => [r.slug, r.id]),
    )
    for (const program of TEMPLATE_EXAMPLES) {
      for (const lang of ['uk', 'en'] as const) {
        const { programName, templates } = exampleToSaveInputs(program, lang, idBySlug)
        await asUser(me.userId, async (tx) => {
          const ids: string[] = []
          for (const tpl of templates) {
            const items = tpl.items.map((i) => ({
              exercise_id: i.exerciseId,
              target_sets: i.targetSets,
              target_reps_min: i.targetRepsMin,
              target_reps_max: i.targetRepsMax,
              rest_s: i.restS,
              notes: i.notes,
              superset: i.superset,
            }))
            const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, $1, $2, $3::jsonb) as id`, [
              tpl.name,
              tpl.notes,
              JSON.stringify(items),
            ])
            ids.push(r.id)
          }
          const [p] = await rows<{ id: string }>(tx, `select public.save_program(null, $1, $2::uuid[]) as id`, [programName, ids])
          const days = await rows(tx, `select template_id from public.program_templates where program_id = $1 order by position`, [p.id])
          expect(days.map((d) => d.template_id)).toEqual(ids)
          const [w] = await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2, $3) as id`, [me.athleteId, ids[0], p.id])
          const [{ n }] = await rows<{ n: number }>(tx, `select count(*)::int as n from public.workout_exercises where workout_id = $1`, [w.id])
          expect(n).toBe(program.days[0].items.length)
          await tx.query(`delete from public.workouts where id = $1`, [w.id])
        })
      }
    }
  })
})

describe('continuing a finished workout', () => {
  let me: { userId: string; athleteId: string }
  let client: { userId: string; athleteId: string }
  let pkg: string

  /** A workout by `by` for `athleteId` with one bench exercise and these sets done / planned. */
  async function workout(athleteId: string, done: boolean[], { by = me.userId, membership = null as string | null } = {}) {
    return asUser(by, async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id, membership_id) values ($1, $2) returning id`, [
        athleteId,
        membership,
      ])
      const [we] = await rows<{ id: string }>(
        tx,
        `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
        [w.id, benchId],
      )
      for (const [i, d] of done.entries()) {
        await tx.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, $2, 60, 8, $3)`, [
          we.id,
          i + 1,
          d ? new Date().toISOString() : null,
        ])
      }
      return w.id
    })
  }

  const finish = (id: string, by = me.userId) => asUser(by, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
  const resume = (id: string, by = me.userId) =>
    asUser(by, (tx) => rows<{ workout_id: string; athlete_id: string }>(tx, `select * from public.resume_workout($1)`, [id]))
  /** Moves a finished workout back in time: started 2 h before it finished, finished `ago` ago. */
  const finishedAgo = (id: string, ago: string) =>
    db.query(`update public.workouts set started_at = now() - $2::interval - interval '2 hours', finished_at = now() - $2::interval where id = $1`, [
      id,
      ago,
    ])
  const state = async (id: string) =>
    (
      await rows<{ finished_at: string | null; paused_s: number; resumed_by: string | null; fresh: boolean }>(
        db,
        `select finished_at, paused_s, resumed_by, last_activity_at > now() - interval '1 minute' as fresh from public.workouts where id = $1`,
        [id],
      )
    )[0]

  beforeAll(async () => {
    me = await createUser('Resumer')
    client = await createUser('Resumeclient')
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [trainer.userId])
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, client.athleteId])
    pkg = await asUser(trainer.userId, async (tx) =>
      (
        await rows<{ id: string }>(
          tx,
          `insert into public.memberships (athlete_id, kind, trainer_id, sessions_total) values ($1, 'trainer', $2, 10) returning id`,
          [client.athleteId, trainer.userId],
        )
      )[0].id,
    )
  })

  it('reopens my workout without counting the break, and finishes it again with the new sets', async () => {
    const id = await workout(me.athleteId, [true, false])
    await finish(id)
    await finishedAgo(id, '20 minutes')

    expect(await resume(id)).toEqual([{ workout_id: id, athlete_id: me.athleteId }])
    const reopened = await state(id)
    expect(reopened).toMatchObject({ finished_at: null, resumed_by: me.userId, fresh: true })
    expect(reopened.paused_s).toBeGreaterThanOrEqual(20 * 60 - 5)
    expect(reopened.paused_s).toBeLessThanOrEqual(20 * 60 + 5)
    // A second tap (or the other device) changes nothing.
    await resume(id)
    expect((await state(id)).paused_s).toBe(reopened.paused_s)

    // The planned set was dropped at the finish; one more done set joins the one kept.
    await asUser(me.userId, (tx) =>
      tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at)
         select we.id, 5, 70, 6, now() from public.workout_exercises we where we.workout_id = $1`,
        [id],
      ),
    )
    const [res] = await asUser(me.userId, (tx) => rows(tx, `select * from public.finish_workout($1)`, [id]))
    expect(res.completed_sets).toBe(2)
    const [summary] = await rows(db, `select set_count, paused_s from public.workout_summaries where id = $1`, [id])
    expect(summary).toEqual({ set_count: 2, paused_s: reopened.paused_s })
  })

  it('shows the admin the break too, in every view of a workout', async () => {
    const admin = await createUser('Resumeadmin')
    await db.query(`update public.profiles set is_admin = true where id = $1`, [admin.userId])
    const id = await workout(me.athleteId, [true])
    await finish(id)
    await finishedAgo(id, '20 minutes')
    await resume(id)
    const { paused_s: paused } = await state(id)
    expect(paused).toBeGreaterThan(0)

    const live = await asUser(admin.userId, (tx) => rows(tx, `select id, paused_s from public.admin_live_workouts() where id = $1`, [id]))
    expect(live).toEqual([{ id, paused_s: paused }])
    await finish(id)
    const asAdmin = <T extends Row>(sql: string) => asUser(admin.userId, (tx) => rows<T>(tx, sql, [id]))
    expect(await asAdmin(`select paused_s from public.admin_athlete_workouts('${me.athleteId}') where id = $1`)).toEqual([{ paused_s: paused }])
    expect(await asAdmin(`select paused_s from public.admin_workouts_export(7, 'UTC') where id = $1`)).toEqual([{ paused_s: paused }])
    const [{ w }] = await asAdmin<{ w: { paused_s: number } }>(`select public.admin_workout($1) as w`)
    expect(w.paused_s).toBe(paused)
  })

  it('refuses after 3 hours, for strangers, and while another workout is going', async () => {
    const old = await workout(me.athleteId, [true])
    await finish(old)
    await finishedAgo(old, '4 hours')
    await expect(resume(old)).rejects.toThrow(/too late/)

    const recent = await workout(me.athleteId, [true])
    await finish(recent)
    await expect(resume(recent, bohdan.userId)).rejects.toThrow(/not found/)

    const going = await workout(me.athleteId, [false])
    await expect(resume(recent)).rejects.toThrow(/in progress/)
    // An abandoned one is closed first and doesn't block.
    await db.query(`update public.workouts set last_activity_at = now() - interval '40 minutes' where id = $1`, [going])
    await resume(recent)
    expect(await rows(db, `select id from public.workouts where id = $1`, [going])).toEqual([])
    await finish(recent)
  })

  it('keeps the break and who continued out of plain updates', async () => {
    const id = await workout(me.athleteId, [true])
    await finish(id)
    await asUser(me.userId, (tx) => tx.query(`update public.workouts set paused_s = 9999, resumed_by = $2 where id = $1`, [id, bohdan.userId]))
    expect(await state(id)).toMatchObject({ paused_s: 0, resumed_by: null })
  })

  it("lets the client continue the trainer's charged session, without a way to refund it", async () => {
    const id = await workout(client.athleteId, [true], { by: trainer.userId, membership: pkg })
    await finish(id, trainer.userId)
    // A plain update is still refused to the client...
    await expect(
      asUser(client.userId, (tx) => tx.query(`update public.workouts set finished_at = null where id = $1`, [id])),
    ).rejects.toThrow(/package trainer/)
    // ...continuing isn't, and the client records it from now on.
    await resume(id, client.userId)
    expect(await state(id)).toMatchObject({ finished_at: null, resumed_by: client.userId })
    const [w] = await rows(db, `select created_by, membership_id from public.workouts where id = $1`, [id])
    expect(w).toEqual({ created_by: trainer.userId, membership_id: pkg })

    // Neither side can discard it: the charge is the trainer's, the recording the client's.
    for (const user of [client.userId, trainer.userId]) {
      const deleted = await asUser(user, (tx) => tx.query(`delete from public.workouts where id = $1`, [id]))
      expect(deleted.affectedRows).toBe(0)
    }
    await finish(id, client.userId)
    const [usage] = await rows(db, `select sessions_used from public.membership_usage where id = $1`, [pkg])
    expect(usage.sessions_used).toBe(1)
  })

  it('hands discarding an uncharged session to whoever continued it', async () => {
    const id = await workout(client.athleteId, [true], { by: trainer.userId })
    await finish(id, trainer.userId)
    await resume(id, client.userId)
    const byTrainer = await asUser(trainer.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [id]))
    expect(byTrainer.affectedRows).toBe(0)
    const byClient = await asUser(client.userId, (tx) => tx.query(`delete from public.workouts where id = $1`, [id]))
    expect(byClient.affectedRows).toBe(1)
  })

  it('continues a split session as a whole, for the trainer who ran it', async () => {
    const other = await createUser('Resumesplit')
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, other.athleteId])
    const groupId = await asUser(trainer.userId, async (tx) =>
      (await rows<{ id: string }>(tx, `select public.start_group_workout($1::uuid[]) as id`, [[client.athleteId, other.athleteId]]))[0].id,
    )
    const members = await rows<{ id: string; athlete_id: string }>(db, `select id, athlete_id from public.workouts where group_id = $1 order by id`, [
      groupId,
    ])
    await asUser(trainer.userId, async (tx) => {
      for (const m of members) {
        const [we] = await rows<{ id: string }>(
          tx,
          `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`,
          [m.id, benchId],
        )
        await tx.query(`insert into public.sets (workout_exercise_id, position, weight_kg, reps, completed_at) values ($1, 1, 50, 10, now())`, [we.id])
      }
      await tx.query(`select * from public.finish_group_workout($1)`, [groupId])
    })

    const clientPart = members.find((m) => m.athlete_id === client.athleteId)!
    await expect(resume(clientPart.id, client.userId)).rejects.toThrow(/only the trainer/)
    const reopened = await resume(clientPart.id, trainer.userId)
    expect(reopened.map((r) => r.workout_id)).toEqual(members.map((m) => m.id))
    const open = await rows(db, `select count(*)::int as n from public.workouts where group_id = $1 and finished_at is null`, [groupId])
    expect(open).toEqual([{ n: 2 }])

    const result = await asUser(trainer.userId, (tx) => rows(tx, `select * from public.finish_group_workout($1)`, [groupId]))
    expect(result.map((r) => r.completed_sets)).toEqual([1, 1])
  })

  it('corrects the sets of a finished workout in place: the athlete and the trainer, not a stranger', async () => {
    const id = await workout(client.athleteId, [true, true, true], { by: trainer.userId, membership: pkg })
    await finish(id, trainer.userId)
    await finishedAgo(id, '2 days')
    await db.query(`update public.workouts set last_activity_at = finished_at where id = $1`, [id])
    const before = await state(id)
    expect(before).toMatchObject({ resumed_by: null, paused_s: 0, fresh: false })
    const setIds = (
      await rows<{ id: string }>(
        db,
        `select s.id from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id
         where we.workout_id = $1 order by s.position`,
        [id],
      )
    ).map((r) => r.id)

    const edit = (by: string, sql: string, params: unknown[]) => asUser(by, (tx) => rows<{ id: string }>(tx, `${sql} returning id`, params))
    expect(await edit(trainer.userId, `update public.sets set weight_kg = 62.5 where id = $1`, [setIds[0]])).toHaveLength(1)
    expect(await edit(client.userId, `update public.sets set reps = 10, rpe = 10 where id = $1`, [setIds[1]])).toHaveLength(1)
    expect(await edit(client.userId, `update public.sets set is_warmup = true where id = $1`, [setIds[2]])).toHaveLength(1)
    expect(await edit(client.userId, `delete from public.sets where id = $1`, [setIds[2]])).toHaveLength(1)
    const stranger = await createUser('Fixer')
    expect(await edit(stranger.userId, `update public.sets set reps = 1 where id = $1`, [setIds[0]])).toEqual([])
    expect(await edit(stranger.userId, `delete from public.sets where id = $1`, [setIds[1]])).toEqual([])

    const sets = await rows(db, `select weight_kg::float as kg, reps, rpe::float as rpe, completed_at is not null as done from public.sets where id = any($1) order by position`, [setIds])
    expect(sets).toEqual([
      { kg: 62.5, reps: 8, rpe: null, done: true },
      { kg: 60, reps: 10, rpe: 10, done: true },
    ])
    // Still the same finished workout: not reopened, not touched as live, no break counted.
    expect(await state(id)).toEqual(before)
  })
})

describe('restoring planned exercises after continuing', () => {
  let me: { userId: string; athleteId: string }
  let squatId: string
  let deadliftId: string
  let template: string

  /** Workout exercises in order: exercise, position, superset, planned sets (weight × reps). */
  const contents = (workoutId: string) =>
    rows<{ exercise_id: string; position: number; superset: number | null; sets: string | null }>(
      db,
      `select we.exercise_id, we.position, we.superset,
              string_agg(s.weight_kg::float || '×' || s.reps || case when s.is_drop then 'd' else '' end, ' ' order by s.position) as sets
       from public.workout_exercises we left join public.sets s on s.workout_exercise_id = we.id
       where we.workout_id = $1 group by we.id order by we.position`,
      [workoutId],
    )
  /** Marks the sets of this exercise done in the workout. */
  const doExercise = (by: string, workoutId: string, exerciseId: string) =>
    asUser(by, (tx) =>
      tx.query(
        `update public.sets set completed_at = now()
         where workout_exercise_id in (select id from public.workout_exercises where workout_id = $1 and exercise_id = $2)`,
        [workoutId, exerciseId],
      ),
    )
  const planned = (by: string, workoutId: string) =>
    asUser(by, async (tx) => (await rows<{ exercise_id: string }>(tx, `select * from public.planned_exercises($1)`, [workoutId])).map((r) => r.exercise_id))
  const restore = (by: string, workoutId: string) =>
    asUser(by, (tx) => rows<{ workout_id: string; added: number }>(tx, `select * from public.restore_planned_exercises($1)`, [workoutId]))

  beforeAll(async () => {
    me = await createUser('Restorer')
    // The trainer's template: readable by their clients.
    await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, me.athleteId])
    squatId = (await rows<{ id: string }>(db, `select id from public.exercises where slug = 'back_squat'`))[0].id
    deadliftId = (await rows<{ id: string }>(db, `select id from public.exercises where slug = 'deadlift'`))[0].id
    await db.query(`update public.profiles set can_be_trainer = true, is_trainer = true where id = $1`, [trainer.userId])
    template = await asUser(trainer.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_template(null, 'Ноги', null, $1::jsonb) as id`, [
        JSON.stringify([
          { exercise_id: benchId, target_sets: 2, target_reps_max: 8, target_weight_kg: 60 },
          { exercise_id: squatId, target_sets: 3, target_reps_max: 5, target_weight_kg: 100, superset: 1 },
          { exercise_id: deadliftId, target_sets: 1, target_reps_max: 3, target_weight_kg: 140, superset: 1 },
        ]),
      ])
      return r.id
    })
  })

  it("gives back the template's exercises that weren't done, prefilled as at the start", async () => {
    const id = await asUser(me.userId, async (tx) => {
      // Last time's squats: they set the weights, drop included.
      const [old] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id, started_at) values ($1, now() - interval '3 days') returning id`, [me.athleteId])
      const [we] = await rows<{ id: string }>(tx, `insert into public.workout_exercises (workout_id, exercise_id, position) values ($1, $2, 0) returning id`, [old.id, squatId])
      await tx.query(
        `insert into public.sets (workout_exercise_id, position, weight_kg, reps, is_drop, completed_at)
         values ($1, 1, 110, 5, false, now()), ($1, 2, 90, 6, true, now())`,
        [we.id],
      )
      await tx.query(`update public.workouts set finished_at = now() - interval '3 days' + interval '1 hour' where id = $1`, [old.id])
      return (await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [me.athleteId, template]))[0].id
    })
    const atStart = await contents(id)
    await doExercise(me.userId, id, benchId)
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
    expect((await contents(id)).map((e) => e.exercise_id)).toEqual([benchId])

    // Nothing to restore into a finished workout.
    await expect(restore(me.userId, id)).rejects.toThrow(/finished/)
    await asUser(me.userId, (tx) => tx.query(`select * from public.resume_workout($1)`, [id]))
    expect(await planned(me.userId, id)).toEqual([benchId, squatId, deadliftId])

    expect(await restore(me.userId, id)).toEqual([{ workout_id: id, added: 2 }])
    const after = await contents(id)
    // At the end, after what's there; the superset kept together, sets as they were at the start.
    expect(after.map((e) => [e.exercise_id, e.position])).toEqual([
      [benchId, 0],
      [squatId, 1],
      [deadliftId, 2],
    ])
    expect(after[1].superset).not.toBeNull()
    expect(after[2].superset).toBe(after[1].superset)
    expect(after.slice(1).map((e) => e.sets)).toEqual(atStart.slice(1).map((e) => e.sets))
    expect(after[1].sets).toBe('110×5 90×6d 110×5 110×5')

    // A second tap adds nothing; strangers find no workout.
    expect(await restore(me.userId, id)).toEqual([{ workout_id: id, added: 0 }])
    expect(await contents(id)).toHaveLength(3)
    await expect(restore(bohdan.userId, id)).rejects.toThrow(/not found/)
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
  })

  it('splits a superset whose partner stayed, and gives nothing to a workout started empty', async () => {
    const id = await asUser(me.userId, async (tx) =>
      (await rows<{ id: string }>(tx, `select public.start_workout_from_template($1, $2) as id`, [me.athleteId, template]))[0].id,
    )
    await doExercise(me.userId, id, squatId)
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
    await asUser(me.userId, (tx) => tx.query(`select * from public.resume_workout($1)`, [id]))
    await restore(me.userId, id)
    const after = await contents(id)
    expect(after.map((e) => [e.exercise_id, e.superset])).toEqual([
      [squatId, 1],
      [benchId, null],
      [deadliftId, null],
    ])
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))

    const empty = await asUser(me.userId, async (tx) => {
      const [w] = await rows<{ id: string }>(tx, `insert into public.workouts (athlete_id) values ($1) returning id`, [me.athleteId])
      return w.id
    })
    expect(await planned(me.userId, empty)).toEqual([])
    expect(await restore(me.userId, empty)).toEqual([{ workout_id: empty, added: 0 }])
    await db.query(`delete from public.workouts where id = $1`, [empty])
  })

  it("gives back a plan day's rows with the week's sets", async () => {
    const ids = { day: crypto.randomUUID(), squat: crypto.randomUUID(), bench: crypto.randomUUID() }
    const plan = await asUser(me.userId, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, `select public.save_plan(null, $1, 'Сила', null, 2, $2::jsonb) as id`, [
        me.athleteId,
        JSON.stringify([
          {
            id: ids.day,
            name: 'День 1',
            rows: [
              { id: ids.bench, exercise_id: benchId, cells: [{ week: 2, sets: [{ w: 62.5, r: 5 }] }] },
              { id: ids.squat, exercise_id: squatId, cells: [{ week: 2, sets: [{ w: 40, r: 5, warmup: true }, { w: 105, r: 3 }] }] },
            ],
          },
        ]),
      ])
      return r.id
    })
    const id = await asUser(me.userId, async (tx) =>
      (await rows<{ id: string }>(tx, `select public.start_workout_from_plan($1, 2, $2) as id`, [plan, ids.day]))[0].id,
    )
    await doExercise(me.userId, id, benchId)
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
    await asUser(me.userId, (tx) => tx.query(`select * from public.resume_workout($1)`, [id]))
    expect(await planned(me.userId, id)).toEqual([benchId, squatId])
    expect(await restore(me.userId, id)).toEqual([{ workout_id: id, added: 1 }])
    const after = await contents(id)
    expect(after.map((e) => [e.exercise_id, e.sets])).toEqual([
      [benchId, '62.5×5'],
      [squatId, '40×5 105×3'],
    ])
    const [row] = await rows(db, `select plan_row_id from public.workout_exercises where workout_id = $1 and exercise_id = $2`, [id, squatId])
    expect(row).toEqual({ plan_row_id: ids.squat })
    await asUser(me.userId, (tx) => tx.query(`select * from public.finish_workout($1)`, [id]))
  })

  it('gives each client of a split session what they lack, at shared positions; only its trainer', async () => {
    const a = await createUser('Restoreclienta')
    const b = await createUser('Restoreclientb')
    for (const c of [a, b]) {
      await db.query(`insert into public.trainer_athletes (trainer_id, athlete_id) values ($1, $2)`, [trainer.userId, c.athleteId])
    }
    const groupId = await asUser(trainer.userId, async (tx) =>
      (await rows<{ id: string }>(tx, `select public.start_group_workout($1::uuid[], null, $2) as id`, [[a.athleteId, b.athleteId], template]))[0].id,
    )
    const part = async (c: { athleteId: string }) =>
      (await rows<{ id: string }>(db, `select id from public.workouts where group_id = $1 and athlete_id = $2`, [groupId, c.athleteId]))[0].id
    const [wa, wb] = [await part(a), await part(b)]
    await doExercise(trainer.userId, wa, benchId)
    await doExercise(trainer.userId, wb, squatId)
    await doExercise(trainer.userId, wb, deadliftId)
    await asUser(trainer.userId, (tx) => tx.query(`select * from public.finish_group_workout($1)`, [groupId]))
    await asUser(trainer.userId, (tx) => tx.query(`select * from public.resume_workout($1)`, [wa]))

    await expect(restore(a.userId, wa)).rejects.toThrow(/only the trainer/)
    const result = await restore(trainer.userId, wb)
    expect(Object.fromEntries(result.map((r) => [r.workout_id, r.added]))).toEqual({ [wa]: 2, [wb]: 1 })
    const pos = async (w: string) => Object.fromEntries((await contents(w)).map((e) => [e.exercise_id, e.position]))
    // Rows line up: the same exercise at the same position for both, after everything there was.
    expect(await pos(wa)).toEqual({ [benchId]: 0, [squatId]: 4, [deadliftId]: 5 })
    expect(await pos(wb)).toEqual({ [squatId]: 1, [deadliftId]: 2, [benchId]: 3 })
  })
})
