-- Templates for h8-trainer migrations. Copy, rename, delete what you don't need.
-- Taken from 20261213000035_favorite_exercises.sql, 20261104000005_hardening.sql,
-- 20261215000037_resume_workout.sql and 20261216000038_admin_resume.sql.

-- h8-trainer: <what this adds, for whom, and why>.
-- * <rule 1, e.g. who can see a row>
-- * <rule 2, e.g. what happens when the account is deleted>

-- 1. Table owned by a person -----------------------------------------------------------------

create table public.things (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  created_at timestamptz not null default now()
);
create index things_user_idx on public.things (user_id);

alter table public.things enable row level security;

create policy things_select on public.things for select to authenticated
  using (user_id = (select auth.uid()));
create policy things_insert on public.things for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy things_update on public.things for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy things_delete on public.things for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.things from anon, authenticated, public;
grant select, insert, update, delete on public.things to authenticated;

-- 1b. Table owned by an athlete (a trainer of the athlete may read/write too) ----------------
--   using (private.can_access_athlete(athlete_id))
--   with check (private.can_access_athlete(athlete_id))

-- 2. RPC for signed-in users -------------------------------------------------------------------

create or replace function public.do_thing(p_thing uuid, p_title text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := trim(p_title);
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if v_title is null or char_length(v_title) not between 1 and 80 then
    raise exception 'title must be 1-80 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.things t where t.id = p_thing and t.user_id = v_uid) then
    raise exception 'not your thing' using errcode = '42501';
  end if;

  update public.things set title = v_title where id = p_thing;
  return p_thing;
end;
$$;

revoke execute on function public.do_thing(uuid, text) from anon, public;
grant execute on function public.do_thing(uuid, text) to authenticated;

-- 3. Admin RPC (read-only report) --------------------------------------------------------------
-- Never return e-mail or other contact data. Name + avatar only.

create or replace function public.admin_things(p_limit integer default 50)
returns table (id uuid, owner_name text, title text, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
    select t.id, p.display_name, t.title, t.created_at
    from public.things t
    join public.profiles p on p.id = t.user_id
    order by t.created_at desc
    limit least(greatest(p_limit, 1), 500);
end;
$$;

revoke execute on function public.admin_things(integer) from anon, public;
grant execute on function public.admin_things(integer) to authenticated;

-- 3b. Admin write: also log it. The action must be allowed by admin_actions_action_check
-- (drop and re-add that constraint with every older action kept; see migration 26).
--   insert into public.admin_actions (admin_id, action, target_id, details)
--   values ((select auth.uid()), '<action>', <target uuid>, jsonb_build_object(...));

-- 4. Changing a function's arguments or return type ---------------------------------------------
-- `create or replace` cannot change them: drop the old signature first, then create, then
-- revoke/grant again, and update the function list in supabase/tests/db.test.ts if the name changed.
--   drop function public.admin_athlete_workouts(uuid, integer);
--   create function public.admin_athlete_workouts(...) ...
