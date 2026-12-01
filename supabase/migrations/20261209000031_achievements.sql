-- h8-trainer: achievements (badges with levels) earned from training history.
-- * achievements: the catalog. Each one reads one metric and has 1–5 thresholds (levels).
--   Names, descriptions and icons live in the app (by id); thresholds live only here.
-- * athlete_achievements: which levels an athlete has, when and on which workout. Earned levels
--   are never taken back, even if the history is edited later.
-- * Evaluated on the server when a workout is finished (any way: the button, a group session,
--   the idle auto-finish), when a custom exercise is created, and when the profile / body weight
--   that "profile_complete" needs is filled in. A failure never blocks finishing a workout.
-- * Weeks, months and hours are counted in the person's time zone (profiles.timezone, else the
--   trainer's for an offline client, else Europe/Kyiv). Weeks start on Monday.
-- * Existing history is evaluated once below, workout by workout, so levels get their real dates;
--   they are marked as seen, so nobody gets a pile of celebrations on the next visit.
-- * Both tables are reachable only through the functions below (RLS on, no policies).

create table public.achievements (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  category text not null check (category in (
    'start', 'workouts', 'consistency', 'volume', 'records', 'strength', 'variety', 'time', 'trainer', 'secret'
  )),
  metric text not null,
  tiers numeric[] not null check (cardinality(tiers) between 1 and 5),
  hidden boolean not null default false,
  sort smallint not null
);

create table public.athlete_achievements (
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  tier smallint not null check (tier between 1 and 5),
  earned_at timestamptz not null default now(),
  workout_id uuid references public.workouts (id) on delete set null,
  seen_at timestamptz,
  primary key (athlete_id, achievement_id, tier)
);
create index athlete_achievements_unseen_idx on public.athlete_achievements (athlete_id) where seen_at is null;

alter table public.achievements enable row level security;
alter table public.athlete_achievements enable row level security;
revoke all on public.achievements from anon, authenticated, public;
revoke all on public.athlete_achievements from anon, authenticated, public;

insert into public.achievements (id, category, metric, tiers, hidden, sort) values
  ('first_workout',    'start',       'workouts',         '{1}',                               false, 10),
  ('first_pr',         'start',       'prs',              '{1}',                               false, 20),
  ('profile_complete', 'start',       'profile_complete', '{1}',                               false, 30),
  ('custom_exercise',  'start',       'custom_exercises', '{1}',                               false, 40),
  ('workouts',         'workouts',    'workouts',         '{10,50,100,500,1000}',              false, 100),
  ('weekly_streak',    'consistency', 'weekly_streak',    '{4,12,26,52}',                      false, 200),
  ('perfect_week',     'consistency', 'perfect_weeks',    '{1,10,50}',                         false, 210),
  ('perfect_month',    'consistency', 'best_month',       '{12}',                              false, 220),
  ('comeback',         'consistency', 'comebacks',        '{1}',                               false, 230),
  ('anniversary',      'consistency', 'days_training',    '{365}',                             false, 240),
  ('volume_total',     'volume',      'volume_total',     '{1000,6000,150000,400000,7300000}', false, 300),
  ('volume_workout',   'volume',      'volume_workout',   '{5000,10000,20000}',                false, 310),
  ('reps_total',       'volume',      'reps_total',       '{1000,10000,100000}',               false, 320),
  ('prs',              'records',     'prs',              '{10,50,100,250}',                   false, 400),
  ('pr_month',         'records',     'prs_month',        '{5}',                               false, 410),
  ('pr_spree',         'records',     'prs_workout',      '{3}',                               false, 420),
  ('plates_bench',     'strength',    'bench_top',        '{60,100,140}',                      false, 500),
  ('plates_squat',     'strength',    'squat_top',        '{100,140,180}',                     false, 510),
  ('plates_deadlift',  'strength',    'deadlift_top',     '{100,140,180,220}',                 false, 520),
  ('bodyweight',       'strength',    'bodyweight_lifts', '{1,2,3}',                           false, 530),
  ('sbd_total',        'strength',    'sbd_total',        '{300,400,500}',                     false, 540),
  ('pull_ups',         'strength',    'pull_ups',         '{10,20,30}',                        false, 550),
  ('push_ups',         'strength',    'push_ups',         '{30,50,100}',                       false, 560),
  ('explorer',         'variety',     'exercises',        '{10,25,50}',                        false, 600),
  ('full_body',        'variety',     'full_body_week',   '{6}',                               false, 610),
  ('leg_day',          'variety',     'leg_days',         '{25,100}',                          false, 620),
  ('early_bird',       'time',        'early_birds',      '{10}',                              false, 700),
  ('night_owl',        'time',        'night_owls',       '{10}',                              false, 710),
  ('weekend',          'time',        'weekend_weeks',    '{1}',                               false, 720),
  ('group_workout',    'trainer',     'group_workouts',   '{1}',                               false, 800),
  ('plan_discipline',  'trainer',     'plan_workouts',    '{10,50}',                           false, 810),
  ('mentor',           'trainer',     'clients_workouts', '{100,500,1000}',                    false, 820),
  ('ten_by_ten',       'secret',      'ten_by_ten',       '{10}',                              true,  900),
  ('midnight',         'secret',      'midnights',        '{1}',                               true,  910);

-- Metrics ------------------------------------------------------------------------------------

-- Every metric for one athlete, from finished workouts up to and including p_until (all of them
-- when null). Sets: completed, warm-ups never count; drops count for volume and reps only.
-- Records follow src/lib/records.ts: a workout sets a record in an exercise when one of its sets
-- beats the best weight, e1RM or set volume of all earlier workouts (the first time doesn't count).
create function private.achievement_metrics(p_athlete uuid, p_until uuid default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_tz text;
  v_cut_start timestamptz;
  v_cut_id uuid;
  m jsonb;
begin
  select a.user_id, private.safe_tz(coalesce(pu.timezone, pc.timezone, 'Europe/Kyiv'))
  into v_user, v_tz
  from public.athletes a
  left join public.profiles pu on pu.id = a.user_id
  left join public.profiles pc on pc.id = a.created_by
  where a.id = p_athlete;
  if not found then
    return '{}'::jsonb;
  end if;

  if p_until is not null then
    select w.started_at, w.id into v_cut_start, v_cut_id from public.workouts w where w.id = p_until;
  end if;

  with
  wk as (
    select w.id, w.started_at, w.group_id, w.plan_id,
      (w.started_at at time zone v_tz) as ls,
      (w.finished_at at time zone v_tz) as lf
    from public.workouts w
    where w.athlete_id = p_athlete
      and w.finished_at is not null
      and (v_cut_start is null or (w.started_at, w.id) <= (v_cut_start, v_cut_id))
  ),
  st as (
    select wk.id as workout_id, wk.started_at, wk.ls, we.exercise_id, e.slug, e.muscle_group,
      s.weight_kg, s.reps, s.is_drop
    from wk
    join public.workout_exercises we on we.workout_id = wk.id
    join public.exercises e on e.id = we.exercise_id
    join public.sets s on s.workout_exercise_id = we.id
    where s.completed_at is not null and not s.is_warmup
  ),
  main as (
    select * from st where not is_drop
  ),
  wx as (
    select workout_id, started_at, ls, exercise_id,
      max(weight_kg) as w,
      round(max(case when reps = 1 then weight_kg when reps <= 12 then weight_kg * (1 + reps / 30.0) end), 1) as e,
      max(weight_kg * reps) as v
    from main
    where weight_kg > 0 and reps > 0
    group by workout_id, started_at, ls, exercise_id
  ),
  wxp as (
    select wx.*,
      max(w) over win as pw,
      max(e) over win as pe,
      max(v) over win as pv,
      count(*) over win as earlier
    from wx
    window win as (partition by exercise_id order by started_at, workout_id rows between unbounded preceding and 1 preceding)
  ),
  prs as (
    select workout_id, ls
    from wxp
    where earlier > 0 and (w > pw or (e is not null and pe is not null and e > pe) or v > pv)
  ),
  weeks as (
    select date_trunc('week', ls)::date as week,
      count(*) as n,
      bool_or(extract(isodow from ls) = 6) as sat,
      bool_or(extract(isodow from ls) = 7) as sun
    from wk
    group by 1
  ),
  lifts as (
    select
      case slug when 'barbell_bench_press' then 'bench' when 'back_squat' then 'squat' else 'deadlift' end as lift,
      ls::date as day,
      max(weight_kg) as top,
      max(case when reps = 1 then weight_kg when reps <= 12 then weight_kg * (1 + reps / 30.0) end) as e1rm
    from main
    where slug in ('barbell_bench_press', 'back_squat', 'deadlift', 'sumo_deadlift') and weight_kg > 0 and reps > 0
    group by 1, 2
  ),
  -- body weight on the day: the last weigh-in on or before it, else the nearest one after
  ratios as (
    select l.lift, max(l.top / bw.kg) as ratio
    from lifts l
    cross join lateral (
      select bm.weight_kg as kg
      from public.body_measurements bm
      where bm.athlete_id = p_athlete and bm.weight_kg is not null
      order by bm.measured_at > l.day, abs(bm.measured_at - l.day)
      limit 1
    ) bw
    group by l.lift
  ),
  body_parts as (
    select date_trunc('week', ls) as week,
      count(distinct case
        when muscle_group in ('legs', 'glutes', 'calves') then 'legs'
        when muscle_group in ('biceps', 'triceps') then 'arms'
        when muscle_group in ('chest', 'back', 'shoulders', 'core') then muscle_group::text
      end) as n
    from st
    group by 1
  )
  select jsonb_build_object(
    'workouts', (select count(*) from wk),
    'weekly_streak', (
      select coalesce(max(c), 0) from (
        select count(*) as c
        from (select week - (row_number() over (order by week))::integer * 7 as run from weeks) x
        group by run
      ) y
    ),
    'perfect_weeks', (select count(*) from weeks where n >= 3),
    'best_month', (select coalesce(max(c), 0) from (select count(*) as c from wk group by date_trunc('month', ls)) x),
    'comebacks', (
      select count(*) from (select started_at - lag(started_at) over (order by started_at, id) as gap from wk) g
      where gap >= interval '30 days'
    ),
    'days_training', (select coalesce(floor(extract(epoch from max(started_at) - min(started_at)) / 86400), 0) from wk),
    'volume_total', (select coalesce(sum(weight_kg * reps), 0) from st),
    'volume_workout', (select coalesce(max(v), 0) from (select sum(weight_kg * reps) as v from st group by workout_id) x),
    'reps_total', (select coalesce(sum(reps), 0) from st),
    'prs', (select count(*) from prs),
    'prs_month', (select coalesce(max(c), 0) from (select count(*) as c from prs group by date_trunc('month', ls)) x),
    'prs_workout', (select coalesce(max(c), 0) from (select count(*) as c from prs group by workout_id) x),
    'bench_top', (select coalesce(max(top), 0) from lifts where lift = 'bench'),
    'squat_top', (select coalesce(max(top), 0) from lifts where lift = 'squat'),
    'deadlift_top', (select coalesce(max(top), 0) from lifts where lift = 'deadlift'),
    'bodyweight_lifts', (
      select count(*) from ratios
      where (lift = 'bench' and ratio >= 1) or (lift = 'squat' and ratio >= 1.5) or (lift = 'deadlift' and ratio >= 2)
    ),
    'sbd_total', (select coalesce(round(sum(best), 1), 0) from (select max(e1rm) as best from lifts group by lift) x),
    'pull_ups', (select coalesce(max(reps), 0) from main where slug = 'pull_up'),
    'push_ups', (select coalesce(max(reps), 0) from main where slug = 'push_up'),
    'exercises', (select count(distinct exercise_id) from st),
    'full_body_week', (select coalesce(max(n), 0) from body_parts),
    'leg_days', (select count(distinct workout_id) from st where muscle_group in ('legs', 'glutes', 'calves')),
    'early_birds', (select count(*) from wk where extract(hour from ls) < 7),
    'night_owls', (select count(*) from wk where extract(hour from ls) >= 21),
    'weekend_weeks', (select count(*) from weeks where sat and sun),
    'midnights', (select count(*) from wk where lf::date > ls::date),
    'ten_by_ten', (select coalesce(max(c), 0) from (select count(*) as c from main where reps >= 10 group by workout_id, exercise_id) x),
    'group_workouts', (select count(*) from wk where group_id is not null),
    'plan_workouts', (select count(*) from wk where plan_id is not null),
    'clients_workouts', (
      select count(*)
      from public.workouts w
      join public.trainer_athletes ta on ta.athlete_id = w.athlete_id
      where v_user is not null
        and ta.trainer_id = v_user
        and w.athlete_id <> p_athlete
        and w.finished_at is not null
        and (v_cut_start is null or w.started_at <= v_cut_start)
    ),
    'profile_complete', (
      select case when
        exists (select 1 from public.profiles p where p.id = v_user and p.sex is not null and p.height_cm is not null)
        and exists (select 1 from public.body_measurements bm where bm.athlete_id = p_athlete and bm.weight_kg is not null)
      then 1 else 0 end
    ),
    'custom_exercises', (select count(*) from public.exercises e where v_user is not null and e.owner_id = v_user)
  )
  into m;

  return m;
end;
$$;

-- Awards every level the metrics reach and the athlete doesn't have yet. With p_workout, only
-- history up to that workout counts and new levels are dated to it. Returns how many were added.
create function private.evaluate_achievements(p_athlete uuid, p_workout uuid default null, p_seen boolean default false)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  m jsonb := private.achievement_metrics(p_athlete, p_workout);
  v_at timestamptz;
  n integer;
begin
  if m = '{}'::jsonb then
    return 0;
  end if;
  v_at := coalesce((select w.finished_at from public.workouts w where w.id = p_workout), now());

  insert into public.athlete_achievements (athlete_id, achievement_id, tier, earned_at, workout_id, seen_at)
  select p_athlete, a.id, t.tier, v_at, p_workout, case when p_seen then now() end
  from public.achievements a
  cross join lateral unnest(a.tiers) with ordinality as t(threshold, tier)
  where coalesce((m ->> a.metric)::numeric, 0) >= t.threshold
  on conflict (athlete_id, achievement_id, tier) do nothing;

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Triggers -----------------------------------------------------------------------------------

create function private.achievements_on_finish() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_trainer_athlete uuid;
begin
  if old.finished_at is not null or new.finished_at is null then
    return null;
  end if;
  begin
    perform private.evaluate_achievements(new.athlete_id, new.id);
    -- the client's trainers move towards "mentor"
    for v_trainer_athlete in
      select a.id
      from public.trainer_athletes ta
      join public.athletes a on a.user_id = ta.trainer_id
      where ta.athlete_id = new.athlete_id and a.id <> new.athlete_id
    loop
      perform private.evaluate_achievements(v_trainer_athlete);
    end loop;
  exception when others then
    raise warning 'achievements for workout % failed: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

create function private.achievements_on_athlete_change() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_athlete uuid;
begin
  -- separate branches: each table's row has only its own columns
  if tg_table_name = 'body_measurements' then
    v_athlete := new.athlete_id;
  elsif tg_table_name = 'profiles' then
    select a.id into v_athlete from public.athletes a where a.user_id = new.id;
  elsif tg_table_name = 'exercises' then
    select a.id into v_athlete from public.athletes a where a.user_id = new.owner_id;
  end if;
  if v_athlete is not null then
    begin
      perform private.evaluate_achievements(v_athlete);
    exception when others then
      raise warning 'achievements for athlete % failed: %', v_athlete, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

create trigger workouts_achievements
  after update of finished_at on public.workouts
  for each row execute function private.achievements_on_finish();
create trigger profiles_achievements
  after update of sex, height_cm on public.profiles
  for each row execute function private.achievements_on_athlete_change();
create trigger body_measurements_achievements
  after insert or update of weight_kg on public.body_measurements
  for each row when (new.weight_kg is not null)
  execute function private.achievements_on_athlete_change();
create trigger exercises_achievements
  after insert on public.exercises
  for each row when (new.owner_id is not null)
  execute function private.achievements_on_athlete_change();

revoke execute on function private.achievement_metrics(uuid, uuid) from authenticated, anon, public;
revoke execute on function private.evaluate_achievements(uuid, uuid, boolean) from authenticated, anon, public;
revoke execute on function private.achievements_on_finish() from authenticated, anon, public;
revoke execute on function private.achievements_on_athlete_change() from authenticated, anon, public;

-- Reading ------------------------------------------------------------------------------------

-- The whole catalog for an athlete (self or a linked trainer): current progress and earned
-- levels. A hidden achievement shows no progress until it is earned.
create function public.get_achievements(p_athlete uuid)
returns table (
  id text,
  category text,
  tiers numeric[],
  hidden boolean,
  value numeric,
  earned jsonb
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  m jsonb;
begin
  if not private.can_access_athlete(p_athlete) then
    raise exception 'athlete not found' using errcode = 'P0002';
  end if;
  m := private.achievement_metrics(p_athlete);

  return query
  select a.id, a.category, a.tiers, a.hidden,
    case when a.hidden and e.levels is null then null else coalesce((m ->> a.metric)::numeric, 0) end,
    coalesce(e.levels, '[]'::jsonb)
  from public.achievements a
  left join lateral (
    select jsonb_agg(
      jsonb_build_object('tier', x.tier, 'earned_at', x.earned_at, 'workout_id', x.workout_id, 'seen', x.seen_at is not null)
      order by x.tier
    ) as levels
    from public.athlete_achievements x
    where x.athlete_id = p_athlete and x.achievement_id = a.id
  ) e on true
  order by a.sort;
end;
$$;

-- The person has seen their new levels (only for their own athlete: a trainer looking at a
-- client's achievements doesn't use up the client's celebration).
create function public.mark_achievements_seen(p_athlete uuid) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.athlete_achievements x
  set seen_at = now()
  from public.athletes a
  where a.id = x.athlete_id
    and x.athlete_id = p_athlete
    and a.user_id = (select auth.uid())
    and x.seen_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.get_achievements(uuid) from anon, public;
revoke execute on function public.mark_achievements_seen(uuid) from anon, public;
grant execute on function public.get_achievements(uuid) to authenticated;
grant execute on function public.mark_achievements_seen(uuid) to authenticated;

-- Merging clients ----------------------------------------------------------------------------
-- Same as 20261127000019_drop_pct.sql, plus: achievements move along, and the merged history is
-- evaluated again (quietly) since it may reach new levels.
create or replace function private.merge_athlete(p_from uuid, p_into uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_from = p_into then
    raise exception 'cannot merge a client into itself' using errcode = '22023';
  end if;

  -- lets the workouts guard accept charged workouts changing athlete (packages move with them)
  perform set_config('h8.trusted_move', 'on', true);

  update public.workouts set athlete_id = p_into where athlete_id = p_from;
  update public.body_measurements set athlete_id = p_into where athlete_id = p_from;
  update public.memberships set athlete_id = p_into where athlete_id = p_from;
  update public.client_notes set athlete_id = p_into where athlete_id = p_from;

  insert into public.athlete_exercise_settings (athlete_id, exercise_id, setup_notes, rest_s, drop_pct)
  select p_into, s.exercise_id, s.setup_notes, s.rest_s, s.drop_pct
  from public.athlete_exercise_settings s
  where s.athlete_id = p_from
  on conflict (athlete_id, exercise_id) do nothing;

  insert into public.athlete_achievements (athlete_id, achievement_id, tier, earned_at, workout_id, seen_at)
  select p_into, x.achievement_id, x.tier, x.earned_at, x.workout_id, coalesce(x.seen_at, now())
  from public.athlete_achievements x
  where x.athlete_id = p_from
  on conflict (athlete_id, achievement_id, tier) do nothing;

  update public.assignments a set athlete_id = p_into
  where a.athlete_id = p_from
    and not exists (
      select 1 from public.assignments mine
      where mine.athlete_id = p_into
        and (mine.template_id = a.template_id or mine.program_id = a.program_id)
    );

  -- One active plan per athlete: when both have one, the target keeps theirs and the moved one
  -- is archived (still there with its history, just not current).
  update public.plans set archived_at = now()
  where athlete_id = p_from
    and archived_at is null
    and exists (select 1 from public.plans p where p.athlete_id = p_into and p.archived_at is null);
  update public.plans set athlete_id = p_into where athlete_id = p_from;

  insert into public.trainer_athletes (trainer_id, athlete_id)
  select ta.trainer_id, p_into from public.trainer_athletes ta where ta.athlete_id = p_from
  on conflict do nothing;

  -- Open invites for the old row would otherwise turn into plain invites (athlete_id → null).
  delete from public.invites where athlete_id = p_from and used_at is null;

  delete from public.athletes where id = p_from;

  begin
    perform private.evaluate_achievements(p_into, null, true);
  exception when others then
    raise warning 'achievements for athlete % failed: %', p_into, sqlerrm;
  end;

  perform set_config('h8.trusted_move', 'off', true);
end;
$$;
revoke execute on function private.merge_athlete(uuid, uuid) from authenticated, anon, public;

-- Existing history ---------------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in
    select w.athlete_id, w.id
    from public.workouts w
    where w.finished_at is not null
    order by w.athlete_id, w.started_at, w.id
  loop
    perform private.evaluate_achievements(r.athlete_id, r.id, true);
  end loop;

  -- what doesn't depend on one workout (profile, custom exercises, clients' workouts)
  for r in select a.id from public.athletes a loop
    perform private.evaluate_achievements(r.id, null, true);
  end loop;
end;
$$;
