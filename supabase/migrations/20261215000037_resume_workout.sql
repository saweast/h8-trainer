-- h8-trainer: continuing a finished workout.
-- * A workout finished by mistake, closed automatically after 30 idle minutes, or followed by one
--   more exercise can be opened again for 3 hours after it was finished (resume_workout).
-- * The athlete and their trainers may continue it, a charged one too: discarding a session
--   charged to a package is still for the package trainer alone, so nothing gets refunded.
-- * A split session is continued as a whole, by the trainer who ran it.
-- * The break doesn't count towards the duration (paused_s). Whoever continued records the
--   session from then on (resumed_by); created_by keeps meaning "who ran the session" for stats.
-- * Sets dropped at the finish (planned, not done) stay gone.

alter table public.workouts
  add column paused_s integer not null default 0 check (paused_s >= 0),
  add column resumed_by uuid references public.profiles (id) on delete set null;

-- Only resume_workout() writes these: a plain update can't take a session over or fake a break.
create function private.keep_resume_fields() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('h8.resuming', true) = 'on' then
    return new;
  end if;
  new.paused_s := old.paused_s;
  -- The one who continued deleted their account: the FK clears it.
  if not (new.resumed_by is null and old.resumed_by is not null and not private.profile_exists(old.resumed_by)) then
    new.resumed_by := old.resumed_by;
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_resume_fields() from authenticated, anon, public;

create trigger workouts_keep_resume_fields before update on public.workouts
  for each row execute function private.keep_resume_fields();

-- Continuing ------------------------------------------------------------------------------

-- Reopens the workout (every workout of a split session) and returns what was reopened. Already
-- in progress: reported as is, so a second tap or the other device's tap is harmless.
create function public.resume_workout(p_workout uuid)
returns table (workout_id uuid, athlete_id uuid)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_workout public.workouts;
  v_ids uuid[];
  v_athlete uuid;
begin
  select * into v_workout from public.workouts w where w.id = p_workout for update;
  if not found or not private.can_access_athlete(v_workout.athlete_id) then
    raise exception 'workout not found' using errcode = 'P0002';
  end if;
  if v_workout.group_id is not null and v_workout.created_by is distinct from v_uid then
    raise exception 'only the trainer who ran the session can continue it' using errcode = '42501';
  end if;
  if v_workout.finished_at is not null and v_workout.finished_at < now() - interval '3 hours' then
    raise exception 'too late to continue this workout' using errcode = '22023';
  end if;

  -- The session's workouts finished within the window (a client who did nothing has none left).
  select array_agg(w.id order by w.id) into v_ids
  from public.workouts w
  where w.id = p_workout
    or (
      v_workout.group_id is not null
      and w.group_id = v_workout.group_id
      and w.created_by = v_uid
      and private.can_access_athlete(w.athlete_id)
      and (w.finished_at is null or w.finished_at >= now() - interval '3 hours')
    );
  perform 1 from public.workouts w where w.id = any(v_ids) order by w.id for update;

  -- One workout at a time per athlete. One abandoned since doesn't count; one still going does.
  for v_athlete in
    select distinct w.athlete_id from public.workouts w where w.id = any(v_ids) and w.finished_at is not null
  loop
    perform private.auto_finish_workouts(v_athlete);
    if exists (
      select 1 from public.workouts w
      where w.athlete_id = v_athlete and w.finished_at is null and not (w.id = any(v_ids))
    ) then
      raise exception 'athlete already has a workout in progress' using errcode = '55000';
    end if;
  end loop;

  -- trusted_move: the package guard lets only the package trainer reopen a charged workout by a
  -- plain update; here the client may too (see the header).
  perform set_config('h8.trusted_move', 'on', true);
  perform set_config('h8.resuming', 'on', true);
  update public.workouts w
  set paused_s = w.paused_s + greatest(0, floor(extract(epoch from now() - w.finished_at)))::integer,
      finished_at = null,
      resumed_by = v_uid,
      last_activity_at = now()
  where w.id = any(v_ids) and w.finished_at is not null;
  perform set_config('h8.resuming', 'off', true);
  perform set_config('h8.trusted_move', 'off', true);

  return query select w.id, w.athlete_id from public.workouts w where w.id = any(v_ids) order by w.id;
end;
$$;

revoke execute on function public.resume_workout(uuid) from anon, public;
grant execute on function public.resume_workout(uuid) to authenticated;

-- Discarding ------------------------------------------------------------------------------
-- An in-progress workout belongs to whoever is recording it: after a continue, that is the one
-- who continued.

drop policy workouts_delete on public.workouts;
create policy workouts_delete on public.workouts for delete to authenticated
  using (
    private.can_access_athlete(athlete_id)
    and (
      finished_at is not null
      or coalesce(resumed_by, created_by) is null
      or coalesce(resumed_by, created_by) = (select auth.uid())
    )
    and (
      membership_id is null
      or exists (select 1 from public.memberships m where m.id = membership_id and m.trainer_id = (select auth.uid()))
    )
  );

-- History lists show the duration without the break.
create or replace view public.workout_summaries with (security_invoker = true) as
select
  w.id,
  w.athlete_id,
  w.title,
  w.started_at,
  w.finished_at,
  w.template_id,
  w.membership_id,
  w.created_by,
  count(distinct we.id)::integer as exercise_count,
  count(s.id) filter (where s.completed_at is not null and not s.is_warmup and not s.is_drop)::integer as set_count,
  coalesce(sum(s.weight_kg * s.reps) filter (where s.completed_at is not null and not s.is_warmup), 0) as volume_kg,
  w.paused_s
from public.workouts w
left join public.workout_exercises we on we.workout_id = w.id
left join public.sets s on s.workout_exercise_id = we.id
group by w.id;
