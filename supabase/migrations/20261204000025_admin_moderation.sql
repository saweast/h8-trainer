-- h8-trainer: admin moderation — custom exercises, merging them into the catalog, a log of
-- admin changes, and a read-only data-quality report.
-- * Merging is the one admin action that changes users' data: every reference to a custom
--   exercise (workouts, templates, plans, trainer notes, machine settings) moves to a catalog
--   exercise and the custom one is deleted. History stays; it shows under the catalog name.
-- * admin_actions records who changed what (merges and trainer permission switches). Nobody reads
--   it directly; RLS is on with no policies.
-- * Data quality only reports; the owner or their trainer fixes things.

-- Admin log ------------------------------------------------------------------------------------

create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('merge_exercise', 'set_can_be_trainer')),
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_actions_created_idx on public.admin_actions (created_at desc);
alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated, public;

create or replace function public.admin_set_can_be_trainer(p_user uuid, p_allowed boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before boolean;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  select p.can_be_trainer into v_before from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  update public.profiles
  set can_be_trainer = p_allowed,
      is_trainer = is_trainer and p_allowed
  where id = p_user;

  if v_before is distinct from p_allowed then
    insert into public.admin_actions (admin_id, action, target_id, details)
    values ((select auth.uid()), 'set_can_be_trainer', p_user, jsonb_build_object('allowed', p_allowed));
  end if;
end;
$$;

-- Custom exercises ------------------------------------------------------------------------------

-- Every custom exercise with its owner and where it is used.
create function public.admin_custom_exercises()
returns table (
  id uuid,
  name text,
  muscle_group public.muscle_group,
  equipment public.equipment_type,
  owner_id uuid,
  owner_name text,
  owner_avatar_url text,
  created_at timestamptz,
  archived boolean,
  has_guide boolean,
  workouts integer,
  athletes integer,
  templates integer,
  plan_rows integer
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
  select
    e.id,
    e.name,
    e.muscle_group,
    e.equipment,
    e.owner_id,
    p.display_name,
    p.avatar_url,
    e.created_at,
    e.archived_at is not null,
    e.description is not null or e.video_url is not null,
    (select count(distinct we.workout_id)::integer from public.workout_exercises we where we.exercise_id = e.id),
    (
      select count(distinct w.athlete_id)::integer
      from public.workout_exercises we
      join public.workouts w on w.id = we.workout_id
      where we.exercise_id = e.id
    ),
    (select count(distinct te.template_id)::integer from public.template_exercises te where te.exercise_id = e.id),
    (select count(*)::integer from public.plan_rows pr where pr.exercise_id = e.id)
  from public.exercises e
  left join public.profiles p on p.id = e.owner_id
  where e.owner_id is not null
  order by 11 desc, e.created_at desc;
end;
$$;

-- Moves everything that uses a custom exercise onto a catalog exercise (by slug) and deletes the
-- custom one. Returns how many rows moved.
create function public.admin_merge_exercise(p_source uuid, p_target_slug text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_source public.exercises;
  v_target public.exercises;
  v_workouts integer;
  v_templates integer;
  v_plan_rows integer;
  v_notes integer;
  v_settings integer;
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  select * into v_source from public.exercises e where e.id = p_source for update;
  if not found then
    raise exception 'exercise not found' using errcode = 'P0002';
  end if;
  if v_source.owner_id is null then
    raise exception 'only custom exercises can be merged' using errcode = '22023';
  end if;

  select * into v_target from public.exercises e where e.slug = p_target_slug and e.owner_id is null;
  if not found then
    raise exception 'catalog exercise not found' using errcode = 'P0002';
  end if;

  update public.workout_exercises set exercise_id = v_target.id where exercise_id = v_source.id;
  get diagnostics v_workouts = row_count;
  update public.template_exercises set exercise_id = v_target.id where exercise_id = v_source.id;
  get diagnostics v_templates = row_count;
  update public.plan_rows set exercise_id = v_target.id where exercise_id = v_source.id;
  get diagnostics v_plan_rows = row_count;
  update public.client_notes set exercise_id = v_target.id where exercise_id = v_source.id;
  get diagnostics v_notes = row_count;

  -- Machine setup: keep what the athlete already saved for the catalog exercise.
  insert into public.athlete_exercise_settings (athlete_id, exercise_id, setup_notes, rest_s, updated_at)
  select s.athlete_id, v_target.id, s.setup_notes, s.rest_s, s.updated_at
  from public.athlete_exercise_settings s
  where s.exercise_id = v_source.id
  on conflict (athlete_id, exercise_id) do nothing;
  get diagnostics v_settings = row_count;
  delete from public.athlete_exercise_settings where exercise_id = v_source.id;

  delete from public.exercises where id = v_source.id;

  v_result := jsonb_build_object(
    'workout_exercises', v_workouts,
    'template_exercises', v_templates,
    'plan_rows', v_plan_rows,
    'client_notes', v_notes,
    'settings', v_settings
  );

  insert into public.admin_actions (admin_id, action, target_id, details)
  values (
    (select auth.uid()),
    'merge_exercise',
    v_source.id,
    v_result || jsonb_build_object(
      'source_name', v_source.name,
      'source_owner_id', v_source.owner_id,
      'target_slug', v_target.slug,
      'target_id', v_target.id
    )
  );

  return v_result;
end;
$$;

-- Recent admin changes, newest first.
create function public.admin_actions_log(p_limit integer default 50)
returns table (
  id uuid,
  admin_name text,
  action text,
  target_id uuid,
  target_name text,
  details jsonb,
  created_at timestamptz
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
  select
    a.id,
    ap.display_name,
    a.action,
    a.target_id,
    case when a.action = 'set_can_be_trainer' then tp.display_name else a.details ->> 'source_name' end,
    a.details,
    a.created_at
  from public.admin_actions a
  left join public.profiles ap on ap.id = a.admin_id
  left join public.profiles tp on tp.id = a.target_id
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Data quality ----------------------------------------------------------------------------------

-- Four read-only lists (up to 100 rows each):
-- * stuck: in progress with no change for 30+ minutes (the auto-finish should have closed them);
-- * empty: finished without a single completed set;
-- * outliers: completed sets over 300 kg or 60 reps, or more than double the athlete's previous
--   best on that exercise (when that best was at least 10 kg), in the last 180 days;
-- * similar_clients: a trainer's clients whose names match after trimming and lower-casing.
create function public.admin_data_quality() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  with
  people as (
    select a.id as athlete_id, coalesce(nullif(p.display_name, ''), a.display_name) as athlete_name, a.user_id
    from public.athletes a
    left join public.profiles p on p.id = a.user_id
  ),
  stuck as (
    select w.id, w.title, w.started_at, w.last_activity_at, pe.athlete_name,
      case when w.created_by is distinct from pe.user_id then tp.display_name end as trainer_name,
      (
        select count(*) from public.workout_exercises we
        join public.sets s on s.workout_exercise_id = we.id
        where we.workout_id = w.id and s.completed_at is not null
      ) as done_sets
    from public.workouts w
    join people pe on pe.athlete_id = w.athlete_id
    left join public.profiles tp on tp.id = w.created_by
    where w.finished_at is null and w.last_activity_at < now() - interval '30 minutes'
    order by w.last_activity_at
    limit 100
  ),
  empties as (
    select w.id, w.title, w.started_at, pe.athlete_name, w.membership_id is not null as charged
    from public.workouts w
    join people pe on pe.athlete_id = w.athlete_id
    where w.finished_at is not null and not exists (
      select 1 from public.workout_exercises we
      join public.sets s on s.workout_exercise_id = we.id
      where we.workout_id = w.id and s.completed_at is not null
    )
    order by w.started_at desc
    limit 100
  ),
  per_workout as (
    select w.athlete_id, we.exercise_id, w.id as workout_id, w.started_at, max(s.weight_kg) as top
    from public.workouts w
    join public.workout_exercises we on we.workout_id = w.id
    join public.sets s on s.workout_exercise_id = we.id
    where w.finished_at is not null and s.completed_at is not null and not s.is_warmup
    group by w.athlete_id, we.exercise_id, w.id, w.started_at
  ),
  with_prev as (
    select pw.*,
      max(pw.top) over (
        partition by pw.athlete_id, pw.exercise_id order by pw.started_at, pw.workout_id
        rows between unbounded preceding and 1 preceding
      ) as prev_best
    from per_workout pw
  ),
  outliers as (
    select s.id as set_id, w.id as workout_id, w.started_at, pe.athlete_name,
      e.slug, e.name as exercise_name, s.weight_kg, s.reps, wp.prev_best,
      case
        when s.weight_kg > 300 then 'heavy'
        when s.reps > 60 then 'reps'
        else 'jump'
      end as reason
    from public.sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id
    join public.workouts w on w.id = we.workout_id
    join public.exercises e on e.id = we.exercise_id
    join people pe on pe.athlete_id = w.athlete_id
    left join with_prev wp on wp.workout_id = w.id and wp.exercise_id = we.exercise_id
    where w.finished_at is not null and s.completed_at is not null and not s.is_warmup
      and w.started_at >= now() - interval '180 days'
      and (
        s.weight_kg > 300
        or s.reps > 60
        or (wp.prev_best >= 10 and s.weight_kg > 2 * wp.prev_best)
      )
    order by w.started_at desc
    limit 100
  ),
  linked as (
    select ta.trainer_id, ta.athlete_id, pe.athlete_name, pe.user_id is not null as has_account,
      lower(regexp_replace(trim(pe.athlete_name), '\s+', ' ', 'g')) as key
    from public.trainer_athletes ta
    join people pe on pe.athlete_id = ta.athlete_id
  ),
  lookalikes as (
    select l.trainer_id, tp.display_name as trainer_name, min(l.athlete_name) as name,
      jsonb_agg(jsonb_build_object('athlete_id', l.athlete_id, 'name', l.athlete_name, 'has_account', l.has_account)
        order by l.has_account desc, l.athlete_name) as clients
    from linked l
    join public.profiles tp on tp.id = l.trainer_id
    group by l.trainer_id, tp.display_name, l.key
    having count(*) > 1
    limit 100
  )
  select jsonb_build_object(
    'stuck', coalesce((select jsonb_agg(to_jsonb(s)) from stuck s), '[]'::jsonb),
    'empty', coalesce((select jsonb_agg(to_jsonb(e)) from empties e), '[]'::jsonb),
    'outliers', coalesce((select jsonb_agg(to_jsonb(o)) from outliers o), '[]'::jsonb),
    'similar_clients', coalesce((select jsonb_agg(to_jsonb(c)) from lookalikes c), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke execute on function public.admin_custom_exercises() from anon, public;
revoke execute on function public.admin_merge_exercise(uuid, text) from anon, public;
revoke execute on function public.admin_actions_log(integer) from anon, public;
revoke execute on function public.admin_data_quality() from anon, public;
grant execute on function public.admin_custom_exercises() to authenticated;
grant execute on function public.admin_merge_exercise(uuid, text) to authenticated;
grant execute on function public.admin_actions_log(integer) to authenticated;
grant execute on function public.admin_data_quality() to authenticated;
