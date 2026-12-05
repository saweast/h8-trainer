-- h8-trainer: the admin sees durations without the break of a continued workout (paused_s,
-- migration 37), like everyone else: one workout, a user's workouts, the CSV export, and the
-- clock of a workout going right now. Only paused_s is added; the rest is as before.

-- One workout --------------------------------------------------------------------------------

create or replace function public.admin_workout(p_workout uuid) returns jsonb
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
    'id', w.id,
    'athlete_id', w.athlete_id,
    'athlete_name', a.display_name,
    'title', w.title,
    'started_at', w.started_at,
    'finished_at', w.finished_at,
    'paused_s', w.paused_s,
    'notes', w.notes,
    'membership_id', w.membership_id,
    'exercises', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', we.id,
          'slug', e.slug,
          'name', e.name,
          'position', we.position,
          'notes', we.notes,
          'sets', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'position', s.position,
                'weight_kg', s.weight_kg,
                'reps', s.reps,
                'is_warmup', s.is_warmup,
                'is_drop', s.is_drop,
                'rpe', s.rpe,
                'completed', s.completed_at is not null
              )
              order by s.position
            )
            from public.sets s
            where s.workout_exercise_id = we.id
          ), '[]'::jsonb)
        )
        order by we.position
      )
      from public.workout_exercises we
      join public.exercises e on e.id = we.exercise_id
      where we.workout_id = w.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.workouts w
  join public.athletes a on a.id = w.athlete_id
  where w.id = p_workout;

  return v_result;
end;
$$;

-- A user's workouts --------------------------------------------------------------------------

drop function public.admin_athlete_workouts(uuid, integer);
create function public.admin_athlete_workouts(p_athlete uuid, p_limit integer default 50)
returns table (
  id uuid,
  title text,
  started_at timestamptz,
  finished_at timestamptz,
  membership_id uuid,
  exercise_count integer,
  set_count integer,
  volume_kg numeric,
  paused_s integer
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  select s.id, s.title, s.started_at, s.finished_at, s.membership_id, s.exercise_count, s.set_count, s.volume_kg, s.paused_s
  from public.workout_summaries s
  where s.athlete_id = p_athlete and s.finished_at is not null
  order by s.started_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke execute on function public.admin_athlete_workouts(uuid, integer) from anon, public;
grant execute on function public.admin_athlete_workouts(uuid, integer) to authenticated;

-- CSV export ----------------------------------------------------------------------------------

drop function public.admin_workouts_export(integer, text);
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
  volume_kg numeric,
  paused_s integer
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
    s.volume_kg,
    s.paused_s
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
revoke execute on function public.admin_workouts_export(integer, text) from anon, public;
grant execute on function public.admin_workouts_export(integer, text) to authenticated;

-- Going right now -----------------------------------------------------------------------------

drop function public.admin_live_workouts();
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
  done_sets integer,
  paused_s integer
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
    ),
    w.paused_s
  from public.workouts w
  join public.athletes a on a.id = w.athlete_id
  left join public.profiles p on p.id = a.user_id
  left join public.profiles tp on tp.id = w.created_by
  where w.finished_at is null
  order by w.started_at desc;
end;
$$;
revoke execute on function public.admin_live_workouts() from anon, public;
grant execute on function public.admin_live_workouts() to authenticated;
