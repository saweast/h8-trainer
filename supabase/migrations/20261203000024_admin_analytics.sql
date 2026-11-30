-- h8-trainer: admin analytics — retention cohorts, trainer ranking, exercise popularity.
-- Read-only, admin-only (security definer + is_admin check), counted in the caller's time zone.
-- * Active in a week: trained (own finished workout or a session they ran) or opened the app.
-- * A trainer's session: a finished workout they logged for someone else's athlete.
-- * Package status mirrors src/lib/membership.ts (active / expiring within 7 days or 2 sessions).

-- Retention ----------------------------------------------------------------------------------

-- Users grouped by the (Monday-based) week they registered, over the last p_weeks weeks; for
-- every cohort and every week since, how many of them were active that week. Weeks that haven't
-- started yet are left out, so the newest cohort has a single cell.
create function public.admin_retention_cohorts(p_weeks integer default 12, p_tz text default 'UTC')
returns table (
  cohort date,
  cohort_size integer,
  week_index integer,
  active integer
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.safe_tz(p_tz);
  v_weeks integer := least(greatest(coalesce(p_weeks, 12), 1), 52);
  v_this_week date := date_trunc('week', (now() at time zone v_tz))::date;
  v_first date;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  v_first := v_this_week - 7 * (v_weeks - 1);

  return query
  with members as (
    select p.id as user_id, date_trunc('week', (p.created_at at time zone v_tz))::date as cohort
    from public.profiles p
    where (p.created_at at time zone v_tz)::date >= v_first
  ),
  activity as (
    select a.user_id, date_trunc('week', (w.started_at at time zone v_tz))::date as wk
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where a.user_id is not null and w.finished_at is not null
      and w.started_at >= (v_first::timestamp at time zone v_tz)
    union
    select w.created_by, date_trunc('week', (w.started_at at time zone v_tz))::date
    from public.workouts w
    where w.created_by is not null and w.finished_at is not null
      and w.started_at >= (v_first::timestamp at time zone v_tz)
    union
    select u.user_id, date_trunc('week', u.day::timestamp)::date
    from public.user_activity_days u
    where u.day >= v_first
  ),
  cohorts as (
    select m.cohort, count(*)::integer as cohort_size from members m group by m.cohort
  )
  select
    c.cohort,
    c.cohort_size,
    g.n,
    (
      select count(distinct m.user_id)::integer
      from members m
      join activity act on act.user_id = m.user_id
      where m.cohort = c.cohort and act.wk = c.cohort + 7 * g.n
    )
  from cohorts c
  cross join generate_series(0, v_weeks - 1) as g(n)
  where c.cohort + 7 * g.n <= v_this_week
  order by c.cohort, g.n;
end;
$$;

-- Trainers -------------------------------------------------------------------------------------

-- Everyone allowed to train or with clients: clients, sessions in the last p_days days (and the
-- span before), group sessions, packages and invites.
create function public.admin_trainers(p_days integer default 30, p_tz text default 'UTC')
returns table (
  trainer_id uuid,
  display_name text,
  avatar_url text,
  is_trainer boolean,
  clients integer,
  clients_offline integer,
  clients_active integer,
  sessions integer,
  sessions_prev integer,
  group_sessions integer,
  packages_active integer,
  packages_expiring integer,
  invites_created integer,
  invites_used integer
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_today date := (now() at time zone v_tz)::date;
  v_from timestamptz;
  v_prev timestamptz;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  v_from := (v_today - v_days + 1)::timestamp at time zone v_tz;
  v_prev := (v_today - 2 * v_days + 1)::timestamp at time zone v_tz;

  return query
  with trainers as (
    select p.id, p.display_name, p.avatar_url, p.is_trainer
    from public.profiles p
    where p.can_be_trainer or exists (select 1 from public.trainer_athletes ta where ta.trainer_id = p.id)
  ),
  ran as (
    select w.created_by as trainer_id, w.started_at, w.group_id
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where w.finished_at is not null and w.created_by is not null
      and w.created_by is distinct from a.user_id
      and w.started_at >= v_prev
  ),
  packages as (
    select
      mu.trainer_id,
      mu.starts_on <= v_today
        and (mu.ends_on is null or mu.ends_on >= v_today)
        and (mu.sessions_total is null or mu.sessions_used < mu.sessions_total) as usable,
      (mu.ends_on is not null and mu.ends_on - v_today <= 7)
        or (mu.sessions_total is not null and mu.sessions_total - mu.sessions_used <= 2) as ending
    from public.membership_usage mu
    where mu.kind = 'trainer'
  )
  select
    t.id,
    t.display_name,
    t.avatar_url,
    t.is_trainer,
    (select count(*)::integer from public.trainer_athletes ta where ta.trainer_id = t.id),
    (
      select count(*)::integer from public.trainer_athletes ta
      join public.athletes a on a.id = ta.athlete_id
      where ta.trainer_id = t.id and a.user_id is null
    ),
    (
      select count(*)::integer from public.trainer_athletes ta
      where ta.trainer_id = t.id and exists (
        select 1 from public.workouts w
        where w.athlete_id = ta.athlete_id and w.finished_at is not null and w.started_at >= v_from
      )
    ),
    (select count(*)::integer from ran s where s.trainer_id = t.id and s.started_at >= v_from),
    (select count(*)::integer from ran s where s.trainer_id = t.id and s.started_at < v_from),
    (
      select count(distinct s.group_id)::integer from ran s
      where s.trainer_id = t.id and s.started_at >= v_from and s.group_id is not null
    ),
    (select count(*)::integer from packages pk where pk.trainer_id = t.id and pk.usable),
    (select count(*)::integer from packages pk where pk.trainer_id = t.id and pk.usable and pk.ending),
    (select count(*)::integer from public.invites i where i.trainer_id = t.id and i.created_at >= v_from),
    (select count(*)::integer from public.invites i where i.trainer_id = t.id and i.used_at >= v_from)
  from trainers t
  order by 8 desc, 5 desc, lower(t.display_name);
end;
$$;

-- Exercises ------------------------------------------------------------------------------------

-- Every catalog exercise (used or not) and every custom one used in the last p_days days:
-- workouts, people and completed working sets in the period, and workouts all-time.
create function public.admin_exercise_stats(p_days integer default 30, p_tz text default 'UTC')
returns table (
  exercise_id uuid,
  slug text,
  name text,
  muscle_group public.muscle_group,
  equipment public.equipment_type,
  is_custom boolean,
  workouts integer,
  athletes integer,
  sets integer,
  workouts_all_time integer
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_from timestamptz := ((now() at time zone v_tz)::date - v_days + 1)::timestamp at time zone v_tz;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  with uses as (
    select
      we.exercise_id,
      count(distinct w.id) filter (where w.started_at >= v_from)::integer as workouts,
      count(distinct w.athlete_id) filter (where w.started_at >= v_from)::integer as athletes,
      count(distinct w.id)::integer as workouts_all_time
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where w.finished_at is not null
    group by we.exercise_id
  ),
  done_sets as (
    select we.exercise_id, count(*)::integer as n
    from public.sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id
    join public.workouts w on w.id = we.workout_id
    where w.finished_at is not null and w.started_at >= v_from
      and s.completed_at is not null and not s.is_warmup and not s.is_drop
    group by we.exercise_id
  )
  select
    e.id,
    e.slug,
    e.name,
    e.muscle_group,
    e.equipment,
    e.owner_id is not null,
    coalesce(u.workouts, 0),
    coalesce(u.athletes, 0),
    coalesce(ds.n, 0),
    coalesce(u.workouts_all_time, 0)
  from public.exercises e
  left join uses u on u.exercise_id = e.id
  left join done_sets ds on ds.exercise_id = e.id
  where (e.owner_id is null and e.archived_at is null) or coalesce(u.workouts, 0) > 0
  order by 7 desc, 9 desc, e.name;
end;
$$;

revoke execute on function public.admin_retention_cohorts(integer, text) from anon, public;
revoke execute on function public.admin_trainers(integer, text) from anon, public;
revoke execute on function public.admin_exercise_stats(integer, text) from anon, public;
grant execute on function public.admin_retention_cohorts(integer, text) to authenticated;
grant execute on function public.admin_trainers(integer, text) to authenticated;
grant execute on function public.admin_exercise_stats(integer, text) to authenticated;
