-- h8-trainer: a continued workout gets back what its template or plan day had and it lacks.
-- Exercises not done were dropped at the finish (or removed by hand); after "Continue" the app
-- offers them back with one tap. They come at the end, in the template's order, prefilled exactly
-- as at the start: the spec sets, or last time's sets by number with their drops, else the targets
-- (a plan row: the week's cell, else last time as it was). In a split session they come back for
-- every client who lacks them, at the same positions, so the rows stay shared.
--
-- The prefill of one exercise moves into helpers, so starting and restoring can't drift apart.

-- Prefill --------------------------------------------------------------------------------------

-- The planned sets of one template exercise in a new workout exercise (as the caller: RLS decides).
create function private.prefill_template_sets(p_we uuid, p_athlete uuid, p_workout uuid, p_template_exercise uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  te public.template_exercises;
begin
  select * into te from public.template_exercises where id = p_template_exercise;
  if te.id is null then
    return;
  end if;

  if te.sets is not null then
    perform private.insert_spec_sets(p_we, te.sets);
    return;
  end if;

  -- chain = which working set a row is (drops share the number of the set they continue)
  with lp as (
    select l.ord, l.weight_kg, l.reps, l.is_drop,
           count(*) filter (where not l.is_drop) over (order by l.ord) as chain
    from public.last_performance(p_athlete, te.exercise_id, p_workout)
      with ordinality as l(workout_id, performed_at, position, weight_kg, reps, is_warmup, is_drop, ord)
    where not l.is_warmup
  ),
  prev as (
    select chain as rn, weight_kg, reps from lp where not is_drop
  ),
  last_prev as (
    select weight_kg, reps from prev order by rn desc limit 1
  ),
  planned as (
    select
      g.n::bigint as n,
      0::bigint as k,
      coalesce(p.weight_kg, lp2.weight_kg, te.target_weight_kg, 0) as weight_kg,
      coalesce(p.reps, lp2.reps, te.target_reps_max, te.target_reps_min, 0) as reps,
      false as is_drop
    from generate_series(1, te.target_sets) as g(n)
    left join prev p on p.rn = g.n
    left join last_prev lp2 on true
    union all
    -- last time's drops come back on the same set, at last time's weights
    select d.chain, row_number() over (partition by d.chain order by d.ord), d.weight_kg, d.reps, true
    from lp d
    where d.is_drop and d.chain between 1 and te.target_sets
  )
  insert into public.sets (workout_exercise_id, position, weight_kg, reps, is_drop)
  select p_we, row_number() over (order by n, k), weight_kg, reps, is_drop
  from planned;
end;
$$;

-- The planned sets of one plan row: the week's cell, or last time as it was, drops included.
create function private.prefill_plan_sets(p_we uuid, p_athlete uuid, p_workout uuid, p_row uuid, p_week integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_sets jsonb;
  v_exercise uuid;
begin
  select c.sets into v_sets from public.plan_cells c where c.plan_row_id = p_row and c.week = p_week;
  if v_sets is not null then
    perform private.insert_spec_sets(p_we, v_sets);
    return;
  end if;

  select r.exercise_id into v_exercise from public.plan_rows r where r.id = p_row;
  insert into public.sets (workout_exercise_id, position, weight_kg, reps, is_warmup, is_drop)
  select p_we, lp.position, lp.weight_kg, lp.reps, lp.is_warmup, lp.is_drop
  from public.last_performance(p_athlete, v_exercise, p_workout) lp;
end;
$$;

revoke execute on function private.prefill_template_sets(uuid, uuid, uuid, uuid) from anon, public;
revoke execute on function private.prefill_plan_sets(uuid, uuid, uuid, uuid, integer) from anon, public;
grant execute on function private.prefill_template_sets(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function private.prefill_plan_sets(uuid, uuid, uuid, uuid, integer) to authenticated;

-- Starting (unchanged behaviour, now through the helpers) ---------------------------------------

create or replace function public.start_workout_from_template(
  p_athlete uuid,
  p_template uuid,
  p_program uuid default null,
  p_membership uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_workout uuid := gen_random_uuid();
  v_name text;
  v_we uuid;
  te record;
begin
  select name into v_name from public.templates where id = p_template;
  if v_name is null then
    raise exception 'template not found' using errcode = 'P0002';
  end if;

  insert into public.workouts (id, athlete_id, title, template_id, program_id, membership_id)
  values (v_workout, p_athlete, v_name, p_template, p_program, p_membership);

  for te in
    select * from public.template_exercises where template_id = p_template order by position
  loop
    v_we := gen_random_uuid();
    insert into public.workout_exercises (id, workout_id, exercise_id, position, notes, superset)
    values (v_we, v_workout, te.exercise_id, te.position, te.notes, te.superset);
    perform private.prefill_template_sets(v_we, p_athlete, v_workout, te.id);
  end loop;

  return v_workout;
end;
$$;

create or replace function public.start_workout_from_plan(
  p_plan uuid,
  p_week integer,
  p_day uuid,
  p_membership uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_plan public.plans;
  v_day public.plan_days;
  v_workout uuid := gen_random_uuid();
  v_we uuid;
  r record;
begin
  select * into v_plan from public.plans where id = p_plan;
  if v_plan.id is null or v_plan.athlete_id is null then
    raise exception 'plan not found' using errcode = 'P0002';
  end if;
  select * into v_day from public.plan_days where id = p_day and plan_id = p_plan;
  if v_day.id is null then
    raise exception 'day not found' using errcode = 'P0002';
  end if;
  if p_week not between 1 and v_plan.weeks then
    raise exception 'week out of range' using errcode = '22023';
  end if;

  insert into public.workouts (id, athlete_id, title, plan_id, plan_day_id, plan_week, membership_id)
  values (v_workout, v_plan.athlete_id, left(coalesce(nullif(v_day.name, ''), v_plan.name), 80),
          p_plan, p_day, p_week, p_membership);

  for r in select * from public.plan_rows where plan_day_id = p_day order by position loop
    v_we := gen_random_uuid();
    insert into public.workout_exercises (id, workout_id, exercise_id, position, notes, plan_row_id, superset)
    values (v_we, v_workout, r.exercise_id, r.position, r.notes, r.id, r.superset);
    perform private.prefill_plan_sets(v_we, v_plan.athlete_id, v_workout, r.id, p_week);
  end loop;

  return v_workout;
end;
$$;

-- Restoring ------------------------------------------------------------------------------------

-- What a workout was started from: its plan day's rows, else its template's exercises, in order.
create function private.planned_items(p_workout uuid)
returns table (item_id uuid, exercise_id uuid, item_position integer, superset integer, notes text, is_plan_row boolean)
language sql stable
set search_path = ''
as $$
  select r.id, r.exercise_id, r.position, r.superset, r.notes, true
  from public.workouts w
  join public.plan_rows r on r.plan_day_id = w.plan_day_id
  where w.id = p_workout
  union all
  select te.id, te.exercise_id, te.position, te.superset, te.notes, false
  from public.workouts w
  join public.template_exercises te on te.template_id = w.template_id
  where w.id = p_workout and w.plan_day_id is null
  order by 3
$$;
revoke execute on function private.planned_items(uuid) from anon, public;
grant execute on function private.planned_items(uuid) to authenticated;

-- The exercises of the workout's template or plan day, in order (none for a workout started empty).
-- The app compares them with the workout to offer the missing ones back.
create function public.planned_exercises(p_workout uuid)
returns table (exercise_id uuid)
language sql stable
set search_path = ''
as $$
  select i.exercise_id from private.planned_items(p_workout) i order by i.item_position
$$;

-- Adds the template's (plan day's) exercises that the live workout lacks: in a split session, to
-- every client's part that lacks them. Returns how many were added to each workout. A repeated
-- call (a second tap, the other device) finds nothing missing and adds nothing.
create function public.restore_planned_exercises(p_workout uuid)
returns table (workout_id uuid, added integer)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  w public.workouts;
  v_members uuid[];
  v_items jsonb;
  v_base integer;
  v_offset integer;
  m record;
  it record;
  v_we uuid;
  v_added integer;
begin
  select * into w from public.workouts x where x.id = p_workout;
  if w.id is null then
    raise exception 'workout not found' using errcode = 'P0002';
  end if;
  if w.finished_at is not null then
    raise exception 'workout is finished' using errcode = '55000';
  end if;
  if w.group_id is not null and w.created_by is distinct from (select auth.uid()) then
    raise exception 'only the trainer who ran the session can do this' using errcode = '42501';
  end if;

  -- Locked, so a call running at the same time waits, then finds nothing missing.
  perform 1 from public.workouts x
  where (x.id = w.id or (w.group_id is not null and x.group_id = w.group_id and x.created_by is not distinct from w.created_by))
    and x.finished_at is null
  order by x.id
  for update;
  select array_agg(x.id order by x.id) into v_members
  from public.workouts x
  where (x.id = w.id or (w.group_id is not null and x.group_id = w.group_id and x.created_by is not distinct from w.created_by))
    and x.finished_at is null;

  -- Missing for at least one client, in the template's order.
  select coalesce(jsonb_agg(to_jsonb(i) order by i.item_position), '[]'::jsonb) into v_items
  from private.planned_items(p_workout) i
  where exists (
    select 1 from unnest(v_members) as mm(id)
    where not exists (select 1 from public.workout_exercises we where we.workout_id = mm.id and we.exercise_id = i.exercise_id)
  );

  -- After everything anyone has, with superset numbers clear of the ones in use. A superset whose
  -- partners didn't all come back is just an exercise.
  select coalesce(max(we.position), -1) + 1, coalesce(max(we.superset), 0) into v_base, v_offset
  from public.workout_exercises we
  where we.workout_id = any(v_members);

  for m in select x.id, x.athlete_id, x.plan_week from public.workouts x where x.id = any(v_members) order by x.id loop
    v_added := 0;
    for it in
      select (e ->> 'item_id')::uuid as item_id,
             (e ->> 'exercise_id')::uuid as exercise_id,
             (e ->> 'notes') as notes,
             (e ->> 'is_plan_row')::boolean as is_plan_row,
             case
               when (e ->> 'superset') is not null
                and (select count(*) from jsonb_array_elements(v_items) o where o ->> 'superset' = e ->> 'superset') > 1
               then (e ->> 'superset')::integer + v_offset
             end as superset,
             (ord - 1)::integer as rank
      from jsonb_array_elements(v_items) with ordinality as t(e, ord)
      order by ord
    loop
      continue when exists (
        select 1 from public.workout_exercises we where we.workout_id = m.id and we.exercise_id = it.exercise_id
      );
      v_we := gen_random_uuid();
      insert into public.workout_exercises (id, workout_id, exercise_id, position, notes, plan_row_id, superset)
      values (v_we, m.id, it.exercise_id, v_base + it.rank, it.notes,
              case when it.is_plan_row then it.item_id end, case when it.superset <= 1000 then it.superset end);
      if it.is_plan_row then
        perform private.prefill_plan_sets(v_we, m.athlete_id, m.id, it.item_id, m.plan_week);
      else
        perform private.prefill_template_sets(v_we, m.athlete_id, m.id, it.item_id);
      end if;
      v_added := v_added + 1;
    end loop;

    workout_id := m.id;
    added := v_added;
    return next;
  end loop;
end;
$$;

revoke execute on function public.planned_exercises(uuid) from anon, public;
revoke execute on function public.restore_planned_exercises(uuid) from anon, public;
grant execute on function public.planned_exercises(uuid) to authenticated;
grant execute on function public.restore_planned_exercises(uuid) to authenticated;
