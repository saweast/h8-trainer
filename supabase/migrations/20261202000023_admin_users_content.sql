-- h8-trainer: admin — per-user stats, a user's page, the content feed and CSV export data.
-- Everything stays read-only and admin-only (security definer + is_admin check); no emails.
-- * workouts: a user's own finished workouts (their athlete, whoever logged them).
-- * sessions: finished workouts the user logged for someone else (a trainer's sessions).
-- * last active: the later of the last day they opened the app and their last workout or session.

create index workouts_created_by_idx on public.workouts (created_by, started_at desc) where created_by is not null;

-- Users list ---------------------------------------------------------------------------------

drop function public.admin_users();

create function public.admin_users()
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  is_admin boolean,
  can_be_trainer boolean,
  is_trainer boolean,
  created_at timestamptz,
  clients_count integer,
  workouts_count integer,
  sessions_count integer,
  last_workout_at timestamptz,
  last_opened_on date
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  with own as (
    select a.user_id, count(*)::integer as n, max(w.started_at) as last_at
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where a.user_id is not null and w.finished_at is not null
    group by a.user_id
  ),
  ran as (
    select w.created_by as user_id, count(*)::integer as n, max(w.started_at) as last_at
    from public.workouts w
    join public.athletes a on a.id = w.athlete_id
    where w.finished_at is not null and w.created_by is not null and w.created_by is distinct from a.user_id
    group by w.created_by
  ),
  seen as (
    select u.user_id, max(u.day) as last_day from public.user_activity_days u group by u.user_id
  ),
  links as (
    select ta.trainer_id, count(*)::integer as n from public.trainer_athletes ta group by ta.trainer_id
  )
  select
    p.id,
    p.display_name,
    p.avatar_url,
    p.is_admin,
    p.can_be_trainer,
    p.is_trainer,
    p.created_at,
    coalesce(l.n, 0),
    coalesce(o.n, 0),
    coalesce(r.n, 0),
    nullif(greatest(coalesce(o.last_at, '-infinity'), coalesce(r.last_at, '-infinity')), '-infinity'),
    s.last_day
  from public.profiles p
  left join own o on o.user_id = p.id
  left join ran r on r.user_id = p.id
  left join seen s on s.user_id = p.id
  left join links l on l.trainer_id = p.id
  order by lower(p.display_name), p.created_at;
end;
$$;

-- One user ------------------------------------------------------------------------------------

-- Profile, counters, trainers and what they created. Null when the user doesn't exist.
create function public.admin_user(p_user uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url,
    'is_admin', p.is_admin,
    'can_be_trainer', p.can_be_trainer,
    'is_trainer', p.is_trainer,
    'locale', p.locale,
    'created_at', p.created_at,
    'athlete_id', a.id,
    'workouts_count', (
      select count(*) from public.workouts w where w.athlete_id = a.id and w.finished_at is not null
    ),
    'workouts_with_trainer', (
      select count(*) from public.workouts w
      where w.athlete_id = a.id and w.finished_at is not null and w.created_by is distinct from p.id
    ),
    'sessions_count', (
      select count(*) from public.workouts w
      join public.athletes wa on wa.id = w.athlete_id
      where w.created_by = p.id and w.finished_at is not null and wa.user_id is distinct from p.id
    ),
    'last_workout_at', (
      select max(w.started_at) from public.workouts w
      where w.finished_at is not null and (w.athlete_id = a.id or w.created_by = p.id)
    ),
    'last_opened_on', (select max(u.day) from public.user_activity_days u where u.user_id = p.id),
    'opened_days_30', (
      select count(*) from public.user_activity_days u where u.user_id = p.id and u.day > current_date - 30
    ),
    'clients_count', (select count(*) from public.trainer_athletes ta where ta.trainer_id = p.id),
    'trainers', coalesce((
      select jsonb_agg(jsonb_build_object('id', tp.id, 'display_name', tp.display_name) order by ta.created_at)
      from public.trainer_athletes ta
      join public.profiles tp on tp.id = ta.trainer_id
      where ta.athlete_id = a.id
    ), '[]'::jsonb),
    'custom_exercises', (select count(*) from public.exercises e where e.owner_id = p.id),
    'templates', (select count(*) from public.templates t where t.owner_id = p.id),
    'programs', (select count(*) from public.programs pr where pr.owner_id = p.id),
    'plan_templates', (select count(*) from public.plans pl where pl.owner_id = p.id and pl.athlete_id is null),
    'client_plans', (select count(*) from public.plans pl where pl.owner_id = p.id and pl.athlete_id is not null)
  )
  into v_result
  from public.profiles p
  left join public.athletes a on a.user_id = p.id
  where p.id = p_user;

  return v_result;
end;
$$;

-- Content feed --------------------------------------------------------------------------------

-- Custom exercises, templates, programs and plans, newest first. Optional filters by kind and
-- owner; pages with a (created_at, id) cursor taken from the last row of the previous page.
create function public.admin_content(
  p_kind text default null,
  p_owner uuid default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50
)
returns table (
  kind text,
  id uuid,
  name text,
  owner_id uuid,
  owner_name text,
  owner_avatar_url text,
  created_at timestamptz,
  info jsonb
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_kind is not null and p_kind not in ('exercise', 'template', 'program', 'plan') then
    raise exception 'unknown content kind' using errcode = '22023';
  end if;

  return query
  select c.kind, c.id, c.name, c.owner_id, op.display_name, op.avatar_url, c.created_at, c.info
  from (
    select 'exercise'::text as kind, e.id, e.name, e.owner_id, e.created_at,
      jsonb_build_object(
        'muscle_group', e.muscle_group,
        'equipment', e.equipment,
        'archived', e.archived_at is not null,
        'uses', (select count(*) from public.workout_exercises we where we.exercise_id = e.id)
      ) as info
    from public.exercises e
    where e.owner_id is not null and (p_kind is null or p_kind = 'exercise')
    union all
    select 'template', t.id, t.name, t.owner_id, t.created_at,
      jsonb_build_object(
        'exercises', (select count(*) from public.template_exercises te where te.template_id = t.id),
        'uses', (select count(*) from public.workouts w where w.template_id = t.id)
      )
    from public.templates t
    where p_kind is null or p_kind = 'template'
    union all
    select 'program', pr.id, pr.name, pr.owner_id, pr.created_at,
      jsonb_build_object(
        'templates', (select count(*) from public.program_templates pt where pt.program_id = pr.id)
      )
    from public.programs pr
    where p_kind is null or p_kind = 'program'
    union all
    select 'plan', pl.id, pl.name, pl.owner_id, pl.created_at,
      jsonb_build_object(
        'weeks', pl.weeks,
        'days', (select count(*) from public.plan_days d where d.plan_id = pl.id),
        'athlete_name', pa.display_name,
        'archived', pl.archived_at is not null
      )
    from public.plans pl
    left join public.athletes pa on pa.id = pl.athlete_id
    where p_kind is null or p_kind = 'plan'
  ) c
  left join public.profiles op on op.id = c.owner_id
  where (p_owner is null or c.owner_id = p_owner)
    and (
      p_before is null
      or c.created_at < p_before
      or (c.created_at = p_before and p_before_id is not null and c.id < p_before_id)
    )
  order by c.created_at desc, c.id desc
  limit v_limit;
end;
$$;

-- CSV export ----------------------------------------------------------------------------------

-- Finished workouts started in the last p_days days (in p_tz), oldest first, for a spreadsheet.
create function public.admin_workouts_export(p_days integer default 30, p_tz text default 'UTC')
returns table (
  id uuid,
  day date,
  started_at timestamptz,
  finished_at timestamptz,
  athlete_name text,
  athlete_has_account boolean,
  trainer_name text,
  title text,
  is_group boolean,
  exercise_count integer,
  set_count integer,
  volume_kg numeric
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_tz text := private.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_from date := (now() at time zone v_tz)::date - v_days + 1;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  select
    s.id,
    (s.started_at at time zone v_tz)::date,
    s.started_at,
    s.finished_at,
    coalesce(nullif(ap.display_name, ''), a.display_name),
    a.user_id is not null,
    case when s.created_by is distinct from a.user_id then tp.display_name end,
    s.title,
    w.group_id is not null,
    s.exercise_count,
    s.set_count,
    s.volume_kg
  from public.workout_summaries s
  join public.workouts w on w.id = s.id
  join public.athletes a on a.id = s.athlete_id
  left join public.profiles ap on ap.id = a.user_id
  left join public.profiles tp on tp.id = s.created_by
  where s.finished_at is not null
    and s.started_at >= (v_from::timestamp at time zone v_tz)
  order by s.started_at
  limit 20000;
end;
$$;

revoke execute on function public.admin_users() from anon, public;
revoke execute on function public.admin_user(uuid) from anon, public;
revoke execute on function public.admin_content(text, uuid, timestamptz, uuid, integer) from anon, public;
revoke execute on function public.admin_workouts_export(integer, text) from anon, public;
grant execute on function public.admin_users() to authenticated;
grant execute on function public.admin_user(uuid) to authenticated;
grant execute on function public.admin_content(text, uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_workouts_export(integer, text) to authenticated;
