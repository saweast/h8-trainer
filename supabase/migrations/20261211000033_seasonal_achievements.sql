-- h8-trainer: seasonal achievements.
-- * "New Year start": a workout on January 1–7; "Independence Day": a workout on August 24. Dates
--   are the person's local dates (same time zone rule as the other achievements).
-- * Levels count the different years the person did it: 1, 3 and 5 years — a reason to come back
--   every season, not a badge earned once.
-- * Same engine as 20261209000031_achievements.sql: two new metrics in achievement_metrics, which
--   is redefined below unchanged otherwise.

alter table public.achievements drop constraint achievements_category_check;
alter table public.achievements add constraint achievements_category_check check (category in (
  'start', 'workouts', 'consistency', 'volume', 'records', 'strength', 'variety', 'time', 'trainer', 'seasonal', 'secret'
));

insert into public.achievements (id, category, metric, tiers, hidden, sort) values
  ('new_year',         'seasonal', 'new_year_years',     '{1,3,5}', false, 850),
  ('independence_day', 'seasonal', 'independence_years', '{1,3,5}', false, 860);

-- Metrics ------------------------------------------------------------------------------------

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

-- Existing history ---------------------------------------------------------------------------
-- Only workouts that may fall in a window (checked in UTC ± a day; the metrics use local dates).

do $$
declare
  r record;
begin
  for r in
    select w.athlete_id, w.id
    from public.workouts w
    where w.finished_at is not null
      and (
        (extract(month from w.started_at) = 1 and extract(day from w.started_at) <= 8)
        or (extract(month from w.started_at) = 12 and extract(day from w.started_at) = 31)
        or (extract(month from w.started_at) = 8 and extract(day from w.started_at) between 23 and 25)
      )
    order by w.athlete_id, w.started_at, w.id
  loop
    perform private.evaluate_achievements(r.athlete_id, r.id, true);
  end loop;
end;
$$;
