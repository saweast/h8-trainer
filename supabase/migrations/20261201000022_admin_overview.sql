-- h8-trainer: the admin's overview page — users, active users, workouts and live sessions.
-- * "Opened the app": user_activity_days keeps one row per user per local day the app was
--   opened (touch_activity() on start). Days only: no times, devices or pages. Nobody reads the
--   table directly (RLS on, no policies); the admin sees it only as counts.
-- * "Trained": derived from workouts, so it has full history. A user trained on a day when a
--   workout of their own athlete started that day, or when they logged one (a trainer running a
--   client's session counts as active too).
-- * A workout is "with a trainer" when someone other than the athlete's own account logged it
--   (every workout of an offline client).
-- * Days are counted in the caller's time zone (p_tz); unknown names fall back to UTC.

-- Activity ----------------------------------------------------------------------------------

create table public.user_activity_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
create index user_activity_days_day_idx on public.user_activity_days (day);
alter table public.user_activity_days enable row level security;
revoke all on public.user_activity_days from anon, authenticated, public;

create index workouts_started_idx on public.workouts (started_at);

create function private.safe_tz(p_tz text) returns text
language plpgsql stable
set search_path = ''
as $$
begin
  if p_tz is null or p_tz = '' then
    return 'UTC';
  end if;
  perform now() at time zone p_tz;
  return p_tz;
exception when invalid_parameter_value then
  return 'UTC';
end;
$$;
revoke execute on function private.safe_tz(text) from authenticated, anon, public;

-- Marks today (in the user's time zone) as a day the signed-in user opened the app.
create function public.touch_activity(p_tz text default 'UTC') returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.user_activity_days (user_id, day)
  values (v_uid, (now() at time zone private.safe_tz(p_tz))::date)
  on conflict do nothing;
end;
$$;

-- Overview ----------------------------------------------------------------------------------

-- Headline numbers for the last p_days days (today included) and the same span before it.
create function public.admin_overview(p_days integer default 30, p_tz text default 'UTC') returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_tz text := private.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_today date := (now() at time zone v_tz)::date;
  v_from date;
  v_prev date;
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  v_from := v_today - v_days + 1;
  v_prev := v_from - v_days;

  with wk as (
    select
      (w.started_at at time zone v_tz)::date as day,
      w.finished_at,
      a.user_id,
      w.created_by,
      w.created_by is distinct from a.user_id as with_trainer
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where w.started_at >= (v_prev::timestamp at time zone v_tz)
  ),
  trained as (
    select wk.user_id, wk.day from wk where wk.user_id is not null
    union
    select wk.created_by, wk.day from wk where wk.created_by is not null
  ),
  opened as (
    select u.user_id, u.day from public.user_activity_days u where u.day >= v_prev
  )
  select jsonb_build_object(
    'from', v_from,
    'to', v_today,
    'users_total', (select count(*) from public.profiles),
    'users_new', (select count(*) from public.profiles p where (p.created_at at time zone v_tz)::date >= v_from),
    'users_new_prev', (
      select count(*) from public.profiles p
      where (p.created_at at time zone v_tz)::date >= v_prev and (p.created_at at time zone v_tz)::date < v_from
    ),
    'trainers', (select count(*) from public.profiles p where p.is_trainer and p.can_be_trainer),
    'clients', (select count(distinct ta.athlete_id) from public.trainer_athletes ta),
    'clients_offline', (
      select count(distinct ta.athlete_id)
      from public.trainer_athletes ta
      join public.athletes a on a.id = ta.athlete_id
      where a.user_id is null
    ),
    'workouts', (select count(*) from wk where wk.finished_at is not null and wk.day >= v_from),
    'workouts_with_trainer', (
      select count(*) from wk where wk.finished_at is not null and wk.day >= v_from and wk.with_trainer
    ),
    'workouts_prev', (select count(*) from wk where wk.finished_at is not null and wk.day < v_from),
    'trained', (select count(distinct t.user_id) from trained t where t.day >= v_from),
    'trained_prev', (select count(distinct t.user_id) from trained t where t.day < v_from),
    'opened', (select count(distinct o.user_id) from opened o where o.day >= v_from),
    'opened_prev', (select count(distinct o.user_id) from opened o where o.day < v_from),
    'live', (select count(*) from public.workouts w where w.finished_at is null),
    'tracking_since', (select min(u.day) from public.user_activity_days u)
  )
  into v_result;

  return v_result;
end;
$$;

-- One row per day for the charts. Active users are counted per day (d), over the 7 days ending
-- that day (w) and over 30 days (m). "Opened" counts are null where tracking hadn't covered the
-- whole window yet, so a half-measured week never shows up as a drop.
create function public.admin_activity_series(p_days integer default 30, p_tz text default 'UTC')
returns table (
  day date,
  users_total integer,
  users_new integer,
  workouts_self integer,
  workouts_with_trainer integer,
  trained_d integer,
  trained_w integer,
  trained_m integer,
  opened_d integer,
  opened_w integer,
  opened_m integer
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_today date := (now() at time zone v_tz)::date;
  v_from date;
  v_since date;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  v_from := v_today - v_days + 1;
  select min(u.day) into v_since from public.user_activity_days u;

  return query
  with days as (
    select g::date as day from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') g
  ),
  wk as (
    select
      (w.started_at at time zone v_tz)::date as day,
      w.finished_at,
      a.user_id,
      w.created_by,
      w.created_by is distinct from a.user_id as with_trainer
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where w.started_at >= ((v_from - 29)::timestamp at time zone v_tz)
  ),
  trained as (
    select wk.user_id, wk.day from wk where wk.user_id is not null
    union
    select wk.created_by, wk.day from wk where wk.created_by is not null
  ),
  opened as (
    select u.user_id, u.day from public.user_activity_days u where u.day >= v_from - 29
  ),
  joined as (
    select (p.created_at at time zone v_tz)::date as day from public.profiles p
  )
  select
    d.day,
    (select count(*)::integer from joined j where j.day <= d.day),
    (select count(*)::integer from joined j where j.day = d.day),
    (select count(*)::integer from wk where wk.day = d.day and wk.finished_at is not null and not wk.with_trainer),
    (select count(*)::integer from wk where wk.day = d.day and wk.finished_at is not null and wk.with_trainer),
    (select count(distinct t.user_id)::integer from trained t where t.day = d.day),
    (select count(distinct t.user_id)::integer from trained t where t.day between d.day - 6 and d.day),
    (select count(distinct t.user_id)::integer from trained t where t.day between d.day - 29 and d.day),
    case when v_since is null or d.day < v_since then null
      else (select count(distinct o.user_id)::integer from opened o where o.day = d.day) end,
    case when v_since is null or d.day - 6 < v_since then null
      else (select count(distinct o.user_id)::integer from opened o where o.day between d.day - 6 and d.day) end,
    case when v_since is null or d.day - 29 < v_since then null
      else (select count(distinct o.user_id)::integer from opened o where o.day between d.day - 29 and d.day) end
  from days d
  order by d.day;
end;
$$;

-- Workouts in progress right now, newest first. Idle ones close by themselves after 30 minutes.
create function public.admin_live_workouts()
returns table (
  id uuid,
  title text,
  started_at timestamptz,
  last_activity_at timestamptz,
  athlete_id uuid,
  athlete_name text,
  athlete_avatar_url text,
  trainer_id uuid,
  trainer_name text,
  group_id uuid,
  exercise_count integer,
  done_sets integer
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  select
    w.id,
    w.title,
    w.started_at,
    w.last_activity_at,
    a.id,
    coalesce(nullif(p.display_name, ''), a.display_name),
    p.avatar_url,
    case when w.created_by is distinct from a.user_id then w.created_by end,
    case when w.created_by is distinct from a.user_id then tp.display_name end,
    w.group_id,
    (select count(*)::integer from public.workout_exercises we where we.workout_id = w.id),
    (
      select count(*)::integer
      from public.workout_exercises we
      join public.sets s on s.workout_exercise_id = we.id
      where we.workout_id = w.id and s.completed_at is not null
    )
  from public.workouts w
  join public.athletes a on a.id = w.athlete_id
  left join public.profiles p on p.id = a.user_id
  left join public.profiles tp on tp.id = w.created_by
  where w.finished_at is null
  order by w.started_at desc;
end;
$$;

revoke execute on function public.touch_activity(text) from anon, public;
revoke execute on function public.admin_overview(integer, text) from anon, public;
revoke execute on function public.admin_activity_series(integer, text) from anon, public;
revoke execute on function public.admin_live_workouts() from anon, public;
grant execute on function public.touch_activity(text) to authenticated;
grant execute on function public.admin_overview(integer, text) to authenticated;
grant execute on function public.admin_activity_series(integer, text) to authenticated;
grant execute on function public.admin_live_workouts() to authenticated;
