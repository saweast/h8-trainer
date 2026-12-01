-- h8-trainer: favourite exercises.
-- * A person stars exercises they use often; starred ones come first in the exercise list and in
--   the exercise picker. The star belongs to the person, not to an athlete: a trainer's stars
--   follow them into every client's workout, template and plan.
-- * Only exercises the person can see (catalog, own, or a linked user's custom one) can be
--   starred. Deleting an exercise or the account drops its stars; an archived exercise keeps its
--   star but is hidden from lists anyway.
-- * Only the person sees their stars.

create table public.favorite_exercises (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
create index favorite_exercises_exercise_idx on public.favorite_exercises (exercise_id);

alter table public.favorite_exercises enable row level security;

create policy favorite_exercises_select on public.favorite_exercises for select to authenticated
  using (user_id = (select auth.uid()));
create policy favorite_exercises_insert on public.favorite_exercises for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.exercises e where e.id = exercise_id)
  );
create policy favorite_exercises_delete on public.favorite_exercises for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.favorite_exercises from anon, authenticated, public;
grant select, insert, delete on public.favorite_exercises to authenticated;
