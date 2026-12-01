-- h8-trainer: pausing the weekly streak (injury, illness, vacation).
-- * streak_pauses: date ranges of up to 90 days per athlete, never overlapping. A pause can start
--   up to 14 days back (the injury already happened) and up to 60 days ahead.
-- * A week that a pause touches and that has no workout neither breaks the streak nor counts in it;
--   a workout during a pause still counts. Weeks are the person's local Monday–Sunday weeks.
-- * streak_status(): the current streak (alive while this or last week counts), the best one,
--   whether this week is done, and the active or next pause. The person and their trainer can
--   read it and start / end pauses; the table itself is reachable only through these functions.
-- * Starting a pause re-evaluates achievements: a pause dated back can join two runs.

create table public.streak_pauses (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text not null check (reason in ('injury', 'illness', 'vacation', 'other')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on < 90)
);
create index streak_pauses_athlete_idx on public.streak_pauses (athlete_id, starts_on);

alter table public.streak_pauses enable row level security;
revoke all on public.streak_pauses from anon, authenticated, public;

-- Helpers ------------------------------------------------------------------------------------

-- The athlete's time zone: theirs, else their trainer's (offline client), else Europe/Kyiv.
create function private.athlete_tz(p_athlete uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select private.safe_tz(coalesce(pu.timezone, pc.timezone, 'Europe/Kyiv'))
  from public.athletes a
  left join public.profiles pu on pu.id = a.user_id
  left join public.profiles pc on pc.id = a.created_by
  where a.id = p_athlete
$$;

-- Mondays of the weeks the athlete's pauses touch, counting pause days up to p_until.
create function private.paused_weeks(p_athlete uuid, p_until date) returns setof date
language sql stable security definer
set search_path = ''
as $$
  select distinct date_trunc('week', d)::date
  from public.streak_pauses sp
  cross join lateral generate_series(sp.starts_on::timestamp, least(sp.ends_on, p_until)::timestamp, interval '1 day') as d
  where sp.athlete_id = p_athlete and sp.starts_on <= p_until
$$;

-- Runs of consecutive weeks made of trained weeks and paused ones; `trained` counts only the
-- weeks with a workout.
create function private.streak_runs(p_trained date[], p_paused date[])
returns table (first_week date, last_week date, trained integer)
language sql immutable
set search_path = ''
as $$
  with w as (
    select x.week, bool_or(x.trained) as trained
    from (
      select unnest(p_trained) as week, true as trained
      union all
      select unnest(p_paused), false
    ) x
    group by x.week
  ),
  r as (
    select w.week, w.trained, w.week - (row_number() over (order by w.week))::integer * 7 as run
    from w
  )
  select min(r.week), max(r.week), (count(*) filter (where r.trained))::integer
  from r
  group by r.run
$$;

revoke execute on function private.athlete_tz(uuid) from authenticated, anon, public;
revoke execute on function private.paused_weeks(uuid, date) from authenticated, anon, public;
revoke execute on function private.streak_runs(date[], date[]) from authenticated, anon, public;

-- Metrics ------------------------------------------------------------------------------------
-- Same as 20261211000033_seasonal_achievements.sql, except weekly_streak now skips paused weeks.

create or replace function private.achievement_metrics(p_athlete uuid, p_until uuid default null)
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
    -- paused weeks without training neither break the run nor count in it
    'weekly_streak', (
      select coalesce(max(r.trained), 0)
      from private.streak_runs(
        array(select week from weeks),
        array(select pw from private.paused_weeks(p_athlete, 'infinity'::date) pw)
      ) r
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
    'custom_exercises', (select count(*) from public.exercises e where v_user is not null and e.owner_id = v_user),
    -- seasonal: in how many different years the person trained in the window (local dates)
    'new_year_years', (
      select count(distinct extract(year from ls)) from wk where extract(month from ls) = 1 and extract(day from ls) <= 7
    ),
    'independence_years', (
      select count(distinct extract(year from ls)) from wk where extract(month from ls) = 8 and extract(day from ls) = 24
    )
  )
  into m;

  return m;
end;
$$;

-- Status -------------------------------------------------------------------------------------

create function public.streak_status(p_athlete uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_today date;
  v_week date;
  v_trained date[];
  v_paused date[];
  v_current integer;
  v_best integer;
  v_pause jsonb;
begin
  if not private.can_access_athlete(p_athlete) then
    raise exception 'athlete not found' using errcode = 'P0002';
  end if;
  v_tz := private.athlete_tz(p_athlete);
  v_today := (now() at time zone v_tz)::date;
  v_week := date_trunc('week', v_today)::date;

  select coalesce(array_agg(distinct date_trunc('week', w.started_at at time zone v_tz)::date), '{}')
  into v_trained
  from public.workouts w
  where w.athlete_id = p_athlete and w.finished_at is not null;

  select coalesce(array_agg(pw), '{}') into v_paused from private.paused_weeks(p_athlete, v_today) pw;

  -- still alive while the run reaches this week or last week (this week isn't over yet)
  select coalesce(max(r.trained), 0), coalesce(max(r.trained) filter (where r.last_week >= v_week - 7), 0)
  into v_best, v_current
  from private.streak_runs(v_trained, v_paused) r;

  select jsonb_build_object('id', sp.id, 'starts_on', sp.starts_on, 'ends_on', sp.ends_on, 'reason', sp.reason)
  into v_pause
  from public.streak_pauses sp
  where sp.athlete_id = p_athlete and sp.ends_on >= v_today
  order by sp.starts_on
  limit 1;

  return jsonb_build_object(
    'current', v_current,
    'best', v_best,
    'this_week', v_week = any (v_trained),
    'paused_now', v_pause is not null and (v_pause ->> 'starts_on')::date <= v_today,
    'pause', v_pause,
    'today', v_today
  );
end;
$$;

-- Pausing ------------------------------------------------------------------------------------

create function public.start_streak_pause(p_athlete uuid, p_starts_on date, p_ends_on date, p_reason text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date;
  v_id uuid;
begin
  if not private.can_access_athlete(p_athlete) then
    raise exception 'athlete not found' using errcode = 'P0002';
  end if;
  v_today := (now() at time zone private.athlete_tz(p_athlete))::date;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on or p_ends_on - p_starts_on >= 90
    or p_starts_on < v_today - 14 or p_starts_on > v_today + 60 then
    raise exception 'pause dates out of range' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.streak_pauses sp
    where sp.athlete_id = p_athlete and sp.starts_on <= p_ends_on and sp.ends_on >= p_starts_on
  ) then
    raise exception 'pause overlaps another one' using errcode = '23P01';
  end if;

  insert into public.streak_pauses (athlete_id, starts_on, ends_on, reason, created_by)
  values (p_athlete, p_starts_on, p_ends_on, p_reason, (select auth.uid()))
  returning id into v_id;

  begin
    perform private.evaluate_achievements(p_athlete);
  exception when others then
    raise warning 'achievements for athlete % failed: %', p_athlete, sqlerrm;
  end;
  return v_id;
end;
$$;

-- Ends a pause today (a workout today still counts); one that hasn't started is removed.
create function public.end_streak_pause(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pause public.streak_pauses;
  v_today date;
begin
  select * into v_pause from public.streak_pauses sp where sp.id = p_id;
  if not found or not private.can_access_athlete(v_pause.athlete_id) then
    raise exception 'pause not found' using errcode = 'P0002';
  end if;
  v_today := (now() at time zone private.athlete_tz(v_pause.athlete_id))::date;
  if v_pause.starts_on > v_today then
    delete from public.streak_pauses where id = p_id;
  else
    update public.streak_pauses set ends_on = least(ends_on, v_today) where id = p_id;
  end if;
end;
$$;

revoke execute on function public.streak_status(uuid) from anon, public;
revoke execute on function public.start_streak_pause(uuid, date, date, text) from anon, public;
revoke execute on function public.end_streak_pause(uuid) from anon, public;
grant execute on function public.streak_status(uuid) to authenticated;
grant execute on function public.start_streak_pause(uuid, date, date, text) to authenticated;
grant execute on function public.end_streak_pause(uuid) to authenticated;

-- Merging clients ----------------------------------------------------------------------------
-- Same as 20261209000031_achievements.sql, plus: pauses move along.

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

  update public.streak_pauses set athlete_id = p_into where athlete_id = p_from;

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
