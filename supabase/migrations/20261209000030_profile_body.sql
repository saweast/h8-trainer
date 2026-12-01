-- h8-trainer: a few optional facts about the person, for achievements and (later) leaderboards.
-- * sex, height and birth year: all optional, edited by the person in their profile. Visible only
--   where the profile already is (the person and their linked trainers/clients).
-- * timezone: the IANA name the app last reported (touch_activity, once a day). Lets the server
--   count weeks and "before 7:00" in the person's own time. Not client-editable.

alter table public.profiles
  add column sex text check (sex in ('male', 'female')),
  add column height_cm smallint check (height_cm between 100 and 250),
  add column birth_year smallint check (birth_year between 1920 and 2020),
  add column timezone text check (char_length(timezone) <= 64);

grant update (sex, height_cm, birth_year) on public.profiles to authenticated;

-- Same as before, and also remembers the person's time zone.
create or replace function public.touch_activity(p_tz text default 'UTC') returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tz text := private.safe_tz(p_tz);
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.user_activity_days (user_id, day)
  values (v_uid, (now() at time zone v_tz)::date)
  on conflict do nothing;

  -- 'UTC' is also what an unknown name falls back to: don't overwrite a real zone with it.
  if v_tz <> 'UTC' or p_tz = 'UTC' then
    update public.profiles set timezone = v_tz where id = v_uid and timezone is distinct from v_tz;
  end if;
end;
$$;
