-- h8-trainer: announcements from the admin, shown in the app.
-- * Audience: everyone, trainers (trainer mode on), everyone else, chosen people, or the clients
--   (with an account) of one trainer; optionally only for one interface language.
-- * Shown between starts_at and ends_at. Regular ones can be dismissed; important ones stay
--   until they end.
-- * announcement_reads records who saw (and who dismissed) each one, for the admin's stats.
-- * Both tables are reachable only through the functions below (RLS on, no policies).

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 1000),
  -- an https:// address or a path inside the app ("/profile"); never "//host"
  link_url text check (link_url is null or (char_length(link_url) <= 300 and (link_url ~ '^https://' or link_url ~ '^/([^/].*)?$'))),
  link_label text check (char_length(link_label) <= 40),
  important boolean not null default false,
  audience text not null default 'all' check (audience in ('all', 'trainers', 'athletes', 'users', 'trainer_clients')),
  audience_users uuid[] not null default '{}',
  audience_trainer uuid references public.profiles (id) on delete cascade,
  lang text check (lang in ('uk', 'en')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (audience <> 'users' or cardinality(audience_users) > 0),
  check (audience <> 'trainer_clients' or audience_trainer is not null),
  check ((link_url is null) = (link_label is null))
);
create index announcements_window_idx on public.announcements (starts_at, ends_at);
create trigger announcements_updated_at before update on public.announcements
  for each row execute function private.set_updated_at();

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now(),
  dismissed_at timestamptz,
  primary key (announcement_id, user_id)
);
create index announcement_reads_user_idx on public.announcement_reads (user_id);

alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
revoke all on public.announcements from anon, authenticated, public;
revoke all on public.announcement_reads from anon, authenticated, public;

-- Whether a person is in an audience (same rule for showing and for the admin's counts).
create function private.audience_includes(
  p_audience text,
  p_users uuid[],
  p_trainer uuid,
  p_lang text,
  p_user uuid
) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user
      and (p_lang is null or p.locale = p_lang)
      and case p_audience
        when 'all' then true
        when 'trainers' then p.is_trainer and p.can_be_trainer
        when 'athletes' then not (p.is_trainer and p.can_be_trainer)
        when 'users' then p_user = any (coalesce(p_users, '{}'))
        when 'trainer_clients' then exists (
          select 1
          from public.trainer_athletes ta
          join public.athletes a on a.id = ta.athlete_id
          where ta.trainer_id = p_trainer and a.user_id = p_user
        )
        else false
      end
  )
$$;
revoke execute on function private.audience_includes(text, uuid[], uuid, text, uuid) from authenticated, anon, public;

-- User --------------------------------------------------------------------------------------------

-- Announcements for the signed-in person right now: important first, then newest.
create function public.my_announcements()
returns table (
  id uuid,
  title text,
  body text,
  link_url text,
  link_label text,
  important boolean,
  starts_at timestamptz,
  seen boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return;
  end if;

  return query
  select a.id, a.title, a.body, a.link_url, a.link_label, a.important, a.starts_at, r.user_id is not null
  from public.announcements a
  left join public.announcement_reads r on r.announcement_id = a.id and r.user_id = v_uid
  where a.starts_at <= now()
    and (a.ends_at is null or a.ends_at > now())
    and (r.dismissed_at is null or a.important)
    and private.audience_includes(a.audience, a.audience_users, a.audience_trainer, a.lang, v_uid)
  order by a.important desc, a.starts_at desc;
end;
$$;

-- Marks announcements as seen (only ones currently meant for this person).
create function public.mark_announcements_seen(p_ids uuid[]) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.announcement_reads (announcement_id, user_id)
  select a.id, v_uid
  from public.announcements a
  where a.id = any (coalesce(p_ids, '{}'))
    and a.starts_at <= now()
    and (a.ends_at is null or a.ends_at > now())
    and private.audience_includes(a.audience, a.audience_users, a.audience_trainer, a.lang, v_uid)
  on conflict (announcement_id, user_id) do nothing;
end;
$$;

-- Hides a regular announcement for good; important ones can't be dismissed.
create function public.dismiss_announcement(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a public.announcements;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_a from public.announcements a where a.id = p_id;
  if not found or not private.audience_includes(v_a.audience, v_a.audience_users, v_a.audience_trainer, v_a.lang, v_uid) then
    raise exception 'announcement not found' using errcode = 'P0002';
  end if;
  if v_a.important then
    raise exception 'important announcements stay until they end' using errcode = '22023';
  end if;

  insert into public.announcement_reads (announcement_id, user_id, dismissed_at)
  values (p_id, v_uid, now())
  on conflict (announcement_id, user_id) do update set dismissed_at = now();
end;
$$;

-- Admin -------------------------------------------------------------------------------------------

-- Every announcement with its audience right now and how many saw / dismissed it.
create function public.admin_announcements()
returns table (
  id uuid,
  title text,
  body text,
  link_url text,
  link_label text,
  important boolean,
  audience text,
  audience_users uuid[],
  audience_trainer uuid,
  audience_trainer_name text,
  lang text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by_name text,
  created_at timestamptz,
  audience_size integer,
  seen integer,
  dismissed integer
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
    a.id, a.title, a.body, a.link_url, a.link_label, a.important, a.audience, a.audience_users,
    a.audience_trainer, tp.display_name, a.lang, a.starts_at, a.ends_at, cp.display_name, a.created_at,
    (
      select count(*)::integer from public.profiles p
      where private.audience_includes(a.audience, a.audience_users, a.audience_trainer, a.lang, p.id)
    ),
    (select count(*)::integer from public.announcement_reads r where r.announcement_id = a.id),
    (select count(*)::integer from public.announcement_reads r where r.announcement_id = a.id and r.dismissed_at is not null)
  from public.announcements a
  left join public.profiles tp on tp.id = a.audience_trainer
  left join public.profiles cp on cp.id = a.created_by
  order by a.starts_at desc, a.created_at desc;
end;
$$;

-- How many people an audience reaches (for the editor, before saving).
create function public.admin_announcement_audience(
  p_audience text,
  p_users uuid[] default '{}',
  p_trainer uuid default null,
  p_lang text default null
) returns integer
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select count(*)::integer from public.profiles p
    where private.audience_includes(p_audience, p_users, p_trainer, p_lang, p.id)
  );
end;
$$;

-- Creates (p_id null) or updates an announcement. Fields that don't belong to the chosen audience
-- are cleared, so a later audience change can't resurrect an old list.
create function public.admin_save_announcement(
  p_title text,
  p_body text,
  p_important boolean,
  p_audience text,
  p_id uuid default null,
  p_link_url text default null,
  p_link_label text default null,
  p_audience_users uuid[] default '{}',
  p_audience_trainer uuid default null,
  p_lang text default null,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_link text := nullif(trim(coalesce(p_link_url, '')), '');
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_id is not null and not exists (select 1 from public.announcements a where a.id = p_id) then
    raise exception 'announcement not found' using errcode = 'P0002';
  end if;

  insert into public.announcements as a (
    id, title, body, link_url, link_label, important, audience, audience_users, audience_trainer, lang,
    starts_at, ends_at, created_by
  )
  values (
    v_id,
    trim(coalesce(p_title, '')),
    trim(coalesce(p_body, '')),
    v_link,
    case when v_link is null then null else coalesce(nullif(trim(coalesce(p_link_label, '')), ''), v_link) end,
    coalesce(p_important, false),
    p_audience,
    case when p_audience = 'users' then coalesce(p_audience_users, '{}') else '{}' end,
    case when p_audience = 'trainer_clients' then p_audience_trainer end,
    p_lang,
    coalesce(p_starts_at, now()),
    p_ends_at,
    (select auth.uid())
  )
  on conflict (id) do update set
    title = excluded.title,
    body = excluded.body,
    link_url = excluded.link_url,
    link_label = excluded.link_label,
    important = excluded.important,
    audience = excluded.audience,
    audience_users = excluded.audience_users,
    audience_trainer = excluded.audience_trainer,
    lang = excluded.lang,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at;

  return v_id;
end;
$$;

create function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.announcements where id = p_id;
end;
$$;

revoke execute on function public.my_announcements() from anon, public;
revoke execute on function public.mark_announcements_seen(uuid[]) from anon, public;
revoke execute on function public.dismiss_announcement(uuid) from anon, public;
revoke execute on function public.admin_announcements() from anon, public;
revoke execute on function public.admin_announcement_audience(text, uuid[], uuid, text) from anon, public;
revoke execute on function public.admin_save_announcement(text, text, boolean, text, uuid, text, text, uuid[], uuid, text, timestamptz, timestamptz) from anon, public;
revoke execute on function public.admin_delete_announcement(uuid) from anon, public;
grant execute on function public.my_announcements() to authenticated;
grant execute on function public.mark_announcements_seen(uuid[]) to authenticated;
grant execute on function public.dismiss_announcement(uuid) to authenticated;
grant execute on function public.admin_announcements() to authenticated;
grant execute on function public.admin_announcement_audience(text, uuid[], uuid, text) to authenticated;
grant execute on function public.admin_save_announcement(text, text, boolean, text, uuid, text, text, uuid[], uuid, text, timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_delete_announcement(uuid) to authenticated;
