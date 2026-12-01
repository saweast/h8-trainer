-- h8-trainer: the admin no longer changes users' records. Merging a custom exercise into the
-- catalog (admin_merge_exercise, migration 25) is removed; the custom-exercise list stays as a
-- read-only report. Past merges stay in admin_actions as history.
-- The log now also accepts the account and trainer-request actions added in later migrations.

drop function public.admin_merge_exercise(uuid, text);

alter table public.admin_actions drop constraint admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check check (
  action in (
    'merge_exercise', -- history only, no longer written
    'set_can_be_trainer',
    'block_user',
    'unblock_user',
    'delete_user',
    'trainer_request'
  )
);

-- Several actions in one request (one transaction) must still list in the order they happened.
alter table public.admin_actions alter column created_at set default clock_timestamp();

-- Timestamps can tie (several actions in one request, coarse clocks): a sequence keeps the order.
alter table public.admin_actions add column seq bigint generated always as identity;

-- The target's current name for every action on a person (trainer switch, block, request);
-- merges keep the exercise name they stored; a deleted account has no name left by design.
create or replace function public.admin_actions_log(p_limit integer default 50)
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
    coalesce(tp.display_name, a.details ->> 'source_name'),
    a.details,
    a.created_at
  from public.admin_actions a
  left join public.profiles ap on ap.id = a.admin_id
  left join public.profiles tp on tp.id = a.target_id
  order by a.seq desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
