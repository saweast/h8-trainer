-- h8-trainer: deleting and blocking accounts.
-- * A user deletes their own account in the profile; an admin can delete or block anyone except
--   themself and other admins. Deletion is immediate and complete:
--   - the person's own workouts (including the ones their trainer logged), measurements, packages;
--   - a trainer's clients without an account that no other trainer works with, with their history;
--   - their templates, programs and plans (client plans included);
--   - their custom exercises. Where someone else still uses one (their workouts, templates, plans,
--     trainer notes, machine settings), that person gets their own copy first, so nobody else's
--     history changes.
--   Workouts a trainer logged for clients with an account stay with those clients (logged-by
--   becomes empty). The admin log keeps only the id and the counts, no name.
-- * Blocking: the person can't sign in (Supabase ban) and sees the reason; their data and trainer
--   links stay. Already issued sessions run out within an hour; the app shows the block at once.

-- The migration role must be able to delete and ban auth users; otherwise stop here, before the app
-- ships buttons that can't work (the fallback would be an Edge Function with the service key).
do $$
begin
  if not has_table_privilege(current_user, 'auth.users', 'DELETE') then
    raise exception 'h8: role % cannot delete from auth.users; account deletion needs an Edge Function', current_user;
  end if;
  if not has_column_privilege(current_user, 'auth.users', 'banned_until', 'UPDATE') then
    raise exception 'h8: role % cannot update auth.users.banned_until; blocking needs an Edge Function', current_user;
  end if;
end;
$$;

-- Who logged a record --------------------------------------------------------------------------

-- created_by / feedback_by never change by hand, but must empty when that account is deleted: the
-- foreign key's "on delete set null" reaches the row as an update, and the guard triggers used to
-- put the old id straight back (leaving ids of deleted profiles behind).
create function private.profile_exists(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_id)
$$;
revoke execute on function private.profile_exists(uuid) from anon, public;
grant execute on function private.profile_exists(uuid) to authenticated;

create or replace function private.keep_created_by() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_by is null and old.created_by is not null and not private.profile_exists(old.created_by) then
    return new;
  end if;
  new.created_by := old.created_by;
  return new;
end;
$$;

create or replace function private.stamp_exercise_feedback() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.difficulty is distinct from old.difficulty or new.athlete_feedback is distinct from old.athlete_feedback then
    if new.difficulty is null and nullif(trim(coalesce(new.athlete_feedback, '')), '') is null then
      new.feedback_at := null;
      new.feedback_by := null;
    else
      new.feedback_at := now();
      new.feedback_by := (select auth.uid());
    end if;
  else
    new.feedback_at := old.feedback_at;
    if not (new.feedback_by is null and old.feedback_by is not null and not private.profile_exists(old.feedback_by)) then
      new.feedback_by := old.feedback_by;
    end if;
  end if;
  return new;
end;
$$;

-- Blocks ----------------------------------------------------------------------------------------

create table public.account_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 300),
  blocked_at timestamptz not null default now(),
  blocked_by uuid references public.profiles (id) on delete set null
);
alter table public.account_blocks enable row level security;
revoke all on public.account_blocks from anon, authenticated, public;
grant select on public.account_blocks to authenticated;
-- The blocked person reads their own reason; only admins (through RPCs) write.
create policy account_blocks_select_own on public.account_blocks for select to authenticated
  using (user_id = (select auth.uid()));

create function public.admin_block_user(p_user uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'admins cannot block themselves' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_admin) then
    raise exception 'admins cannot be blocked' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'a reason is required' using errcode = '22023';
  end if;

  insert into public.account_blocks (user_id, reason, blocked_by)
  values (p_user, left(v_reason, 300), (select auth.uid()))
  on conflict (user_id) do update
  set reason = excluded.reason, blocked_at = now(), blocked_by = excluded.blocked_by;

  -- A century, not 'infinity': the auth server reads this column as a regular timestamp.
  update auth.users set banned_until = now() + interval '100 years' where id = p_user;

  insert into public.admin_actions (admin_id, action, target_id, details)
  values ((select auth.uid()), 'block_user', p_user, jsonb_build_object('reason', left(v_reason, 300)));
end;
$$;

create function public.admin_unblock_user(p_user uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  delete from public.account_blocks where user_id = p_user;
  if found then
    update auth.users set banned_until = null where id = p_user;
    insert into public.admin_actions (admin_id, action, target_id)
    values ((select auth.uid()), 'unblock_user', p_user);
  end if;
end;
$$;

-- Deletion --------------------------------------------------------------------------------------

-- Whose an athlete's records are once p_leaving is gone: their own account, otherwise their
-- longest-standing other trainer. Null = nobody can see them any more.
create function private.athlete_heir(p_athlete uuid, p_leaving uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select a.user_id from public.athletes a where a.id = p_athlete and a.user_id is distinct from p_leaving),
    (
      select ta.trainer_id from public.trainer_athletes ta
      where ta.athlete_id = p_athlete and ta.trainer_id <> p_leaving
      order by ta.created_at, ta.trainer_id
      limit 1
    )
  )
$$;

-- Athletes deleted with p_user: their own, and clients without an account nobody else can reach
-- (linked to or created by p_user, no other trainer).
create function private.leaving_athletes(p_user uuid) returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
  from public.athletes a
  where a.user_id = p_user
    or (
      a.user_id is null
      and (
        a.created_by = p_user
        or exists (select 1 from public.trainer_athletes ta where ta.athlete_id = a.id and ta.trainer_id = p_user)
      )
      and not exists (select 1 from public.trainer_athletes ta where ta.athlete_id = a.id and ta.trainer_id <> p_user)
    )
$$;

-- p_user's custom exercises that stay in use elsewhere, and who uses them.
create function private.exercise_heirs(p_user uuid, p_dead uuid[])
returns table (exercise_id uuid, heir uuid)
language sql stable security definer
set search_path = ''
as $$
  select distinct r.exercise_id, r.heir
  from (
    select we.exercise_id, private.athlete_heir(w.athlete_id, p_user) as heir
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    join public.exercises e on e.id = we.exercise_id
    where e.owner_id = p_user and w.athlete_id <> all (p_dead)
    union all
    select te.exercise_id, t.owner_id
    from public.template_exercises te
    join public.templates t on t.id = te.template_id
    join public.exercises e on e.id = te.exercise_id
    where e.owner_id = p_user and t.owner_id <> p_user
    union all
    select pr.exercise_id, pl.owner_id
    from public.plan_rows pr
    join public.plan_days pd on pd.id = pr.plan_day_id
    join public.plans pl on pl.id = pd.plan_id
    join public.exercises e on e.id = pr.exercise_id
    where e.owner_id = p_user and pl.owner_id <> p_user and (pl.athlete_id is null or pl.athlete_id <> all (p_dead))
    union all
    select cn.exercise_id, cn.trainer_id
    from public.client_notes cn
    join public.exercises e on e.id = cn.exercise_id
    where e.owner_id = p_user and cn.trainer_id <> p_user and cn.athlete_id <> all (p_dead)
    union all
    select s.exercise_id, private.athlete_heir(s.athlete_id, p_user)
    from public.athlete_exercise_settings s
    join public.exercises e on e.id = s.exercise_id
    where e.owner_id = p_user and s.athlete_id <> all (p_dead)
  ) r
  where r.heir is not null
$$;

-- What deleting p_user removes (shown before confirming). Null when there is no such user.
create function private.deletion_preview(p_user uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_dead uuid[];
  v_own uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return null;
  end if;
  v_dead := private.leaving_athletes(p_user);
  select a.id into v_own from public.athletes a where a.user_id = p_user;

  return jsonb_build_object(
    'workouts', (select count(*) from public.workouts w where w.athlete_id = v_own and w.finished_at is not null),
    'measurements', (select count(*) from public.body_measurements b where b.athlete_id = v_own),
    'packages', (select count(*) from public.memberships m where m.athlete_id = v_own),
    'templates', (select count(*) from public.templates t where t.owner_id = p_user),
    'programs', (select count(*) from public.programs pr where pr.owner_id = p_user),
    'plans', (select count(*) from public.plans pl where pl.owner_id = p_user),
    'custom_exercises', (select count(*) from public.exercises e where e.owner_id = p_user),
    'offline_clients', (select count(*) from unnest(v_dead) d where d is distinct from v_own),
    'offline_client_workouts', (
      select count(*) from public.workouts w
      where w.athlete_id = any (v_dead) and w.athlete_id is distinct from v_own and w.finished_at is not null
    ),
    'clients_with_account', (
      select count(*) from public.trainer_athletes ta
      join public.athletes a on a.id = ta.athlete_id
      where ta.trainer_id = p_user and a.user_id is not null
    ),
    'packages_sold', (
      select count(*) from public.memberships m where m.trainer_id = p_user and m.athlete_id <> all (v_dead)
    ),
    'exercises_copied', (select count(*) from private.exercise_heirs(p_user, v_dead))
  );
end;
$$;

-- Deletes everything of p_user in an order the foreign keys accept (custom exercises are
-- "on delete restrict" wherever they are used). Returns the preview of what was removed.
create function private.delete_account(p_user uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_summary jsonb := private.deletion_preview(p_user);
  v_dead uuid[] := private.leaving_athletes(p_user);
  r record;
  v_copy uuid;
begin
  if v_summary is null then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  -- 1. Everyone else who uses one of p_user's exercises gets their own copy.
  for r in select * from private.exercise_heirs(p_user, v_dead) loop
    insert into public.exercises (name, muscle_group, equipment, weight_step_kg, default_rest_s, owner_id, description, video_url)
    select e.name, e.muscle_group, e.equipment, e.weight_step_kg, e.default_rest_s, r.heir, e.description, e.video_url
    from public.exercises e
    where e.id = r.exercise_id
    returning id into v_copy;

    update public.workout_exercises we set exercise_id = v_copy
    from public.workouts w
    where w.id = we.workout_id and we.exercise_id = r.exercise_id
      and w.athlete_id <> all (v_dead) and private.athlete_heir(w.athlete_id, p_user) = r.heir;
    update public.template_exercises te set exercise_id = v_copy
    from public.templates t
    where t.id = te.template_id and te.exercise_id = r.exercise_id and t.owner_id = r.heir;
    update public.plan_rows pr set exercise_id = v_copy
    from public.plan_days pd, public.plans pl
    where pd.id = pr.plan_day_id and pl.id = pd.plan_id and pr.exercise_id = r.exercise_id
      and pl.owner_id = r.heir and (pl.athlete_id is null or pl.athlete_id <> all (v_dead));
    update public.client_notes cn set exercise_id = v_copy
    where cn.exercise_id = r.exercise_id and cn.trainer_id = r.heir and cn.athlete_id <> all (v_dead);
    update public.athlete_exercise_settings s set exercise_id = v_copy
    where s.exercise_id = r.exercise_id and s.athlete_id <> all (v_dead)
      and private.athlete_heir(s.athlete_id, p_user) = r.heir;
  end loop;

  -- 2. Their athlete and unreachable clients, with all history.
  delete from public.athletes where id = any (v_dead);
  -- 3. What they built, then their exercises (nothing uses them any more).
  delete from public.plans where owner_id = p_user;
  delete from public.programs where owner_id = p_user;
  delete from public.templates where owner_id = p_user;
  delete from public.exercises where owner_id = p_user;
  -- 4. The account; the profile and everything still hanging off it cascade.
  delete from auth.users where id = p_user;

  return v_summary;
end;
$$;

revoke execute on function private.athlete_heir(uuid, uuid) from authenticated, anon, public;
revoke execute on function private.leaving_athletes(uuid) from authenticated, anon, public;
revoke execute on function private.exercise_heirs(uuid, uuid[]) from authenticated, anon, public;
revoke execute on function private.deletion_preview(uuid) from authenticated, anon, public;
revoke execute on function private.delete_account(uuid) from authenticated, anon, public;

create function public.deletion_preview() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return private.deletion_preview((select auth.uid()));
end;
$$;

create function public.delete_my_account() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.is_admin)
     and (select count(*) from public.profiles p where p.is_admin) = 1 then
    raise exception 'the last admin cannot delete their account' using errcode = '22023';
  end if;
  return private.delete_account(v_uid);
end;
$$;

create function public.admin_deletion_preview(p_user uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return private.deletion_preview(p_user);
end;
$$;

create function public.admin_delete_user(p_user uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_was_trainer boolean;
  v_summary jsonb;
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'admins delete their own account from the profile' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_admin) then
    raise exception 'admins cannot be deleted' using errcode = '22023';
  end if;
  select p.can_be_trainer into v_was_trainer from public.profiles p where p.id = p_user;

  v_summary := private.delete_account(p_user);

  -- No name: the account is meant to be gone.
  insert into public.admin_actions (admin_id, action, target_id, details)
  values ((select auth.uid()), 'delete_user', p_user, v_summary || jsonb_build_object('was_trainer', coalesce(v_was_trainer, false)));
  return v_summary;
end;
$$;

-- Admin lists show blocks -------------------------------------------------------------------------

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
  last_opened_on date,
  blocked_at timestamptz,
  block_reason text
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
    s.last_day,
    b.blocked_at,
    b.reason
  from public.profiles p
  left join own o on o.user_id = p.id
  left join ran r on r.user_id = p.id
  left join seen s on s.user_id = p.id
  left join links l on l.trainer_id = p.id
  left join public.account_blocks b on b.user_id = p.id
  order by lower(p.display_name), p.created_at;
end;
$$;

create or replace function public.admin_user(p_user uuid) returns jsonb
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
    'blocked_at', (select b.blocked_at from public.account_blocks b where b.user_id = p.id),
    'block_reason', (select b.reason from public.account_blocks b where b.user_id = p.id),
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

revoke execute on function public.admin_block_user(uuid, text) from anon, public;
revoke execute on function public.admin_unblock_user(uuid) from anon, public;
revoke execute on function public.deletion_preview() from anon, public;
revoke execute on function public.delete_my_account() from anon, public;
revoke execute on function public.admin_deletion_preview(uuid) from anon, public;
revoke execute on function public.admin_delete_user(uuid) from anon, public;
revoke execute on function public.admin_users() from anon, public;
grant execute on function public.admin_block_user(uuid, text) to authenticated;
grant execute on function public.admin_unblock_user(uuid) to authenticated;
grant execute on function public.deletion_preview() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.admin_deletion_preview(uuid) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_users() to authenticated;
