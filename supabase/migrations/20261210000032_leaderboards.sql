-- h8-trainer: leaderboards.
-- * Opt-in only: profiles.leaderboard_opt_in, off by default, switched by the person. Others see
--   their name, avatar and score, and can find them through filters by sex, weight class, height
--   group and age group (never the exact weight, height or age).
-- * Metrics: per catalog exercise — best estimated 1RM, heaviest weight, most reps in a set, 1RM
--   relative to body weight; overall — volume (optionally one exercise) and finished workouts.
--   Periods: this week / month / year (in the caller's time zone) or all time.
-- * Scope: everyone, or the caller's trainer group (their trainers, the trainers' clients, and,
--   for a trainer, their own clients).
-- * Never counted: warm-ups, unfinished workouts, blocked accounts, clients without an account,
--   custom exercises in per-exercise boards, sets over 300 kg or 60 reps, and sets more than double
--   the athlete's previous best on that exercise (the admin's data-quality rule).
-- * Weight class uses the latest weigh-in on or before today (else the nearest one); the relative
--   board uses the weigh-in nearest to each workout.

alter table public.profiles add column leaderboard_opt_in boolean not null default false;
grant update (leaderboard_opt_in) on public.profiles to authenticated;

-- Groups (keys mirrored in src/lib/leaderboard.ts) -------------------------------------------

-- IPF classes by sex ('m74' = up to 74 kg, 'm120+'); without a sex, 10 kg steps ('w70' = 70–79.9).
create function private.weight_class(p_sex text, p_kg numeric) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_kg is null then null
    when p_sex = 'male' then coalesce(
      (select 'm' || b from unnest(array[59, 66, 74, 83, 93, 105, 120]) as b where p_kg <= b order by b limit 1),
      'm120+'
    )
    when p_sex = 'female' then coalesce(
      (select 'f' || b from unnest(array[47, 52, 57, 63, 69, 76, 84]) as b where p_kg <= b order by b limit 1),
      'f84+'
    )
    when p_kg < 50 then 'w<50'
    when p_kg >= 120 then 'w120+'
    else 'w' || (floor(p_kg / 10) * 10)::integer
  end
$$;

create function private.height_group(p_cm integer) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_cm is null then null
    when p_cm < 165 then 'h<165'
    when p_cm < 175 then 'h165'
    when p_cm < 185 then 'h175'
    else 'h185+'
  end
$$;

create function private.age_group(p_birth_year integer, p_year integer) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_birth_year is null then null
    when p_year - p_birth_year < 18 then 'a<18'
    when p_year - p_birth_year < 25 then 'a18'
    when p_year - p_birth_year < 35 then 'a25'
    when p_year - p_birth_year < 45 then 'a35'
    when p_year - p_birth_year < 55 then 'a45'
    else 'a55+'
  end
$$;

-- The last weigh-in on or before the day, else the nearest one after.
create function private.body_weight_at(p_athlete uuid, p_day date) returns numeric
language sql stable security definer
set search_path = ''
as $$
  select bm.weight_kg
  from public.body_measurements bm
  where bm.athlete_id = p_athlete and bm.weight_kg is not null
  order by bm.measured_at > p_day, abs(bm.measured_at - p_day)
  limit 1
$$;

revoke execute on function private.weight_class(text, numeric) from authenticated, anon, public;
revoke execute on function private.height_group(integer) from authenticated, anon, public;
revoke execute on function private.age_group(integer, integer) from authenticated, anon, public;
revoke execute on function private.body_weight_at(uuid, date) from authenticated, anon, public;

-- Board --------------------------------------------------------------------------------------

-- The top p_limit (at most 100) plus the caller's own row when they take part. Ties share a place.
create function public.leaderboard(
  p_metric text,
  p_exercise uuid default null,
  p_period text default 'all',
  p_sex text default null,
  p_weight_class text default null,
  p_height text default null,
  p_age text default null,
  p_scope text default 'all',
  p_tz text default 'UTC',
  p_limit integer default 50
)
returns table (
  place integer,
  display_name text,
  avatar_url text,
  value numeric,
  is_me boolean,
  total integer
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_tz text := private.safe_tz(p_tz);
  v_from timestamptz;
  v_today date;
  v_per_exercise boolean := p_metric in ('e1rm', 'weight', 'reps', 'relative');
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_metric is null or p_metric not in ('e1rm', 'weight', 'reps', 'relative', 'volume', 'workouts') then
    raise exception 'unknown metric' using errcode = '22023';
  end if;
  if p_period is null or p_period not in ('week', 'month', 'year', 'all') then
    raise exception 'unknown period' using errcode = '22023';
  end if;
  if p_scope is null or p_scope not in ('all', 'trainer') then
    raise exception 'unknown scope' using errcode = '22023';
  end if;
  if (v_per_exercise or p_exercise is not null)
    and not exists (select 1 from public.exercises e where e.id = p_exercise and e.slug is not null) then
    raise exception 'pick an exercise from the catalog' using errcode = '22023';
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_from := case when p_period = 'all' then null else date_trunc(p_period, now() at time zone v_tz) at time zone v_tz end;

  return query
  with
  my_trainers as (
    select ta.trainer_id
    from public.trainer_athletes ta
    join public.athletes a on a.id = ta.athlete_id
    where a.user_id = v_uid
    union
    select v_uid
  ),
  circle as (
    select ta.athlete_id from public.trainer_athletes ta where ta.trainer_id in (select t.trainer_id from my_trainers t)
    union
    select a.id from public.athletes a where a.user_id in (select t.trainer_id from my_trainers t)
  ),
  people as (
    select a.id as athlete_id, p.id as user_id, p.display_name, p.avatar_url, p.sex,
      private.body_weight_at(a.id, v_today) as body_kg
    from public.profiles p
    join public.athletes a on a.user_id = p.id
    where p.leaderboard_opt_in
      and not exists (select 1 from public.account_blocks b where b.user_id = p.id)
      and (p_scope = 'all' or a.id in (select c.athlete_id from circle c))
      and (p_sex is null or p.sex = p_sex)
      and (p_height is null or private.height_group(p.height_cm) = p_height)
      and (p_age is null or private.age_group(p.birth_year, extract(year from v_today)::integer) = p_age)
  ),
  filtered as (
    select pe.*
    from people pe
    where p_weight_class is null
      or private.weight_class(case when p_sex is not null then pe.sex end, pe.body_kg) = p_weight_class
  ),
  wk as (
    select w.id, w.athlete_id, w.started_at
    from public.workouts w
    join filtered f on f.athlete_id = w.athlete_id
    where w.finished_at is not null and (v_from is null or w.started_at >= v_from)
  ),
  st as (
    select wk.athlete_id, wk.id as workout_id, wk.started_at, we.exercise_id, s.weight_kg, s.reps, s.is_drop
    from wk
    join public.workout_exercises we on we.workout_id = wk.id
    join public.sets s on s.workout_exercise_id = we.id
    where s.completed_at is not null
      and not s.is_warmup
      and s.weight_kg <= 300
      and s.reps <= 60
      and (p_exercise is null or we.exercise_id = p_exercise)
  ),
  -- best weight per workout and exercise (all time), for the "doubled overnight" rule
  history as (
    select w.athlete_id, w.id as workout_id, w.started_at, we.exercise_id, max(s.weight_kg) as top
    from public.workouts w
    join filtered f on f.athlete_id = w.athlete_id
    join public.workout_exercises we on we.workout_id = w.id
    join public.sets s on s.workout_exercise_id = we.id
    where (p_exercise is null or we.exercise_id = p_exercise)
      and w.finished_at is not null
      and s.completed_at is not null
      and not s.is_warmup
    group by w.athlete_id, w.id, w.started_at, we.exercise_id
  ),
  prev as (
    select h.workout_id, h.exercise_id,
      max(h.top) over (
        partition by h.athlete_id, h.exercise_id order by h.started_at, h.workout_id
        rows between unbounded preceding and 1 preceding
      ) as prev_best
    from history h
  ),
  sane as (
    select st.*,
      case when not st.is_drop and st.weight_kg > 0 and st.reps between 1 and 12
        then case when st.reps = 1 then st.weight_kg else st.weight_kg * (1 + st.reps / 30.0) end
      end as e1rm
    from st
    left join prev on prev.workout_id = st.workout_id and prev.exercise_id = st.exercise_id
    where not (coalesce(prev.prev_best, 0) >= 10 and st.weight_kg > 2 * prev.prev_best)
  ),
  per_athlete as (
    select s.athlete_id,
      sum(s.weight_kg * s.reps) as volume,
      round(max(s.e1rm), 1) as e1rm,
      max(case when not s.is_drop and s.reps > 0 and s.weight_kg > 0 then s.weight_kg end) as top,
      max(case when not s.is_drop then s.reps end)::numeric as reps
    from sane s
    group by s.athlete_id
  ),
  relative as (
    select d.athlete_id, round(max(d.best / bw.kg), 2) as ratio
    from (
      select s.athlete_id, (s.started_at at time zone v_tz)::date as day, max(s.e1rm) as best
      from sane s
      where p_metric = 'relative' and s.e1rm is not null
      group by 1, 2
    ) d
    cross join lateral (select private.body_weight_at(d.athlete_id, d.day) as kg) bw
    where bw.kg > 0
    group by d.athlete_id
  ),
  workouts_count as (
    select wk.athlete_id, count(*)::numeric as n from wk group by wk.athlete_id
  ),
  scores as (
    select f.user_id, f.display_name, f.avatar_url,
      case p_metric
        when 'workouts' then wc.n
        when 'volume' then pa.volume
        when 'e1rm' then pa.e1rm
        when 'weight' then pa.top
        when 'reps' then pa.reps
        when 'relative' then r.ratio
      end as value
    from filtered f
    left join per_athlete pa on pa.athlete_id = f.athlete_id
    left join relative r on r.athlete_id = f.athlete_id
    left join workouts_count wc on wc.athlete_id = f.athlete_id
  ),
  ranked as (
    select s.*,
      rank() over (order by s.value desc)::integer as place,
      row_number() over (order by s.value desc, s.display_name, s.user_id) as n,
      count(*) over ()::integer as total
    from scores s
    where s.value > 0
  )
  select r.place, r.display_name, r.avatar_url, r.value, r.user_id = v_uid, r.total
  from ranked r
  where r.n <= greatest(1, least(coalesce(p_limit, 50), 100)) or r.user_id = v_uid
  order by r.n;
end;
$$;

revoke execute on function public.leaderboard(text, uuid, text, text, text, text, text, text, text, integer) from anon, public;
grant execute on function public.leaderboard(text, uuid, text, text, text, text, text, text, text, integer) to authenticated;
