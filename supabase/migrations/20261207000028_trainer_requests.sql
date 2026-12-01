-- h8-trainer: asking to become a trainer.
-- * A user without the permission sends a request with an optional "about me"; the admin approves
--   (the permission is granted, the user then switches trainer mode on themself) or declines with
--   a reason the user sees. After a decline, a new request waits 7 days.
-- * One pending request per user. Switching "Can be a trainer" on by hand approves it too.
-- * Users read only their own requests; every write goes through the functions below.

create table public.trainer_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  decline_reason text check (char_length(decline_reason) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  check ((status = 'declined') = (decline_reason is not null))
);
create unique index trainer_requests_one_pending_uq on public.trainer_requests (user_id) where status = 'pending';
create index trainer_requests_user_idx on public.trainer_requests (user_id, created_at desc);
create index trainer_requests_status_idx on public.trainer_requests (status, created_at desc);

alter table public.trainer_requests enable row level security;
revoke all on public.trainer_requests from anon, authenticated, public;
grant select on public.trainer_requests to authenticated;
create policy trainer_requests_select_own on public.trainer_requests for select to authenticated
  using (user_id = (select auth.uid()));

-- User --------------------------------------------------------------------------------------------

create function public.request_trainer(p_message text default null) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_last_decline timestamptz;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.can_be_trainer) then
    raise exception 'already allowed to be a trainer' using errcode = '22023';
  end if;
  if exists (select 1 from public.trainer_requests r where r.user_id = v_uid and r.status = 'pending') then
    raise exception 'a request is already pending' using errcode = '22023';
  end if;
  select max(r.decided_at) into v_last_decline
  from public.trainer_requests r
  where r.user_id = v_uid and r.status = 'declined';
  if v_last_decline > now() - interval '7 days' then
    raise exception 'declined recently; try again after %', v_last_decline + interval '7 days' using errcode = '22023';
  end if;

  insert into public.trainer_requests (user_id, message)
  values (v_uid, nullif(left(trim(coalesce(p_message, '')), 500), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.cancel_trainer_request() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.trainer_requests
  set status = 'cancelled', decided_at = now()
  where user_id = (select auth.uid()) and status = 'pending';
end;
$$;

-- Admin -------------------------------------------------------------------------------------------

-- Pending requests (p_history = false, oldest first) or decided ones (newest first, up to 100).
create function public.admin_trainer_requests(p_history boolean default false)
returns table (
  id uuid,
  user_id uuid,
  display_name text,
  avatar_url text,
  registered_at timestamptz,
  workouts_count integer,
  can_be_trainer boolean,
  message text,
  status text,
  decline_reason text,
  created_at timestamptz,
  decided_at timestamptz,
  decided_by_name text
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
    r.id,
    r.user_id,
    p.display_name,
    p.avatar_url,
    p.created_at,
    (
      select count(*)::integer from public.workouts w
      join public.athletes a on a.id = w.athlete_id
      where a.user_id = r.user_id and w.finished_at is not null
    ),
    p.can_be_trainer,
    r.message,
    r.status,
    r.decline_reason,
    r.created_at,
    r.decided_at,
    dp.display_name
  from public.trainer_requests r
  join public.profiles p on p.id = r.user_id
  left join public.profiles dp on dp.id = r.decided_by
  where (r.status = 'pending') <> coalesce(p_history, false)
  order by
    case when coalesce(p_history, false) then null else r.created_at end asc,
    r.decided_at desc nulls last
  limit 100;
end;
$$;

-- Approve: the user may become a trainer. Decline: the reason is required and shown to the user.
create function public.admin_decide_trainer_request(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.trainer_requests;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 300), '');
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  select * into v_request from public.trainer_requests r where r.id = p_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'request is already %', v_request.status using errcode = '22023';
  end if;

  if p_approve then
    update public.trainer_requests
    set status = 'approved', decided_at = now(), decided_by = (select auth.uid())
    where id = p_id;
    update public.profiles set can_be_trainer = true where id = v_request.user_id;
  else
    if v_reason is null then
      raise exception 'a reason is required to decline' using errcode = '22023';
    end if;
    update public.trainer_requests
    set status = 'declined', decline_reason = v_reason, decided_at = now(), decided_by = (select auth.uid())
    where id = p_id;
  end if;

  insert into public.admin_actions (admin_id, action, target_id, details)
  values (
    (select auth.uid()),
    'trainer_request',
    v_request.user_id,
    jsonb_strip_nulls(jsonb_build_object('approved', p_approve, 'reason', case when p_approve then null else v_reason end))
  );
end;
$$;

-- Counters for the admin's badges (pending trainer requests for now).
create function public.admin_badges() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'trainer_requests', (select count(*) from public.trainer_requests r where r.status = 'pending')
  );
end;
$$;

-- Granting the permission by hand settles a pending request as approved.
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

  if p_allowed then
    update public.trainer_requests
    set status = 'approved', decided_at = now(), decided_by = (select auth.uid())
    where user_id = p_user and status = 'pending';
  end if;

  if v_before is distinct from p_allowed then
    insert into public.admin_actions (admin_id, action, target_id, details)
    values ((select auth.uid()), 'set_can_be_trainer', p_user, jsonb_build_object('allowed', p_allowed));
  end if;
end;
$$;

revoke execute on function public.request_trainer(text) from anon, public;
revoke execute on function public.cancel_trainer_request() from anon, public;
revoke execute on function public.admin_trainer_requests(boolean) from anon, public;
revoke execute on function public.admin_decide_trainer_request(uuid, boolean, text) from anon, public;
revoke execute on function public.admin_badges() from anon, public;
grant execute on function public.request_trainer(text) to authenticated;
grant execute on function public.cancel_trainer_request() to authenticated;
grant execute on function public.admin_trainer_requests(boolean) to authenticated;
grant execute on function public.admin_decide_trainer_request(uuid, boolean, text) to authenticated;
grant execute on function public.admin_badges() to authenticated;
