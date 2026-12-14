---
name: db-migration
description: Add a Supabase migration to h8-trainer (new table, column, RLS policy, RPC, admin RPC, trigger) with tests in PGlite and types from the local database; production gets it in the next release. Use for any change under supabase/migrations or any feature that needs new data on the server.
argument-hint: "[short_snake_name]"
---

# New database migration

The browser talks to Postgres directly, so a migration is the backend: its policies decide who sees
what. Read `supabase/CLAUDE.md` first; it holds the rules this skill applies.

## 1. Name the file

```bash
ls supabase/migrations | tail -1
```

New name = `YYYYMMDD` (not earlier than that file's date) + the next 6-digit number + `_<snake_name>.sql`.
Example after `20261217000039_restore_planned.sql`: `20261218000040_<name>.sql`.
Never edit an existing migration that is on `main`; a hook will refuse it.

## 2. Write it

- Start with a `-- h8-trainer: …` comment: what changes, why, which earlier migrations it touches.
- Copy the shapes from `templates.sql` next to this file (table + RLS + grants, user RPC, admin RPC,
  replacing a function whose signature changes).
- Reuse `private.*` helpers in policies. Use `(select auth.uid())`.
- Changing a function's return type or arguments needs `drop function public.f(old args);` then `create`.
- A new admin write also needs its action name added to `admin_actions_action_check`
  (drop and re-add the constraint, keeping every older action, see migration 26).

## 3. Test it

In `supabase/tests/db.test.ts`:

1. Add/rename/remove the function in the alphabetical list in
   `describe('hardening')` → "keeps RLS helpers and trigger functions out of the public API schema".
2. Add a `describe` block for the feature. Make users with `createUser('Name')`, act as them with
   `asUser(userId, (tx) => …)` and read with `rows(tx, sql, params)`. Cover the allowed case and refused
   cases (another user, a non-trainer, a non-admin); assert refusals with `.rejects.toThrow(...)`.

```bash
npx vitest run supabase/tests/db.test.ts
```

## 4. Review

Run the `db-reviewer` agent on the new migration and test changes. Fix what it reports.

## 5. Client side

- Until types are regenerated, `db.types.ts` does not know the new table or RPC. Don't hand-edit it.
  If the client code is needed before `gen:types`, type the call locally (e.g. `.returns<Row[]>()`) and
  replace it after `gen:types`.
- Update the README section of the feature (Ukrainian), naming the migration and RPCs like the
  existing sections do.

## 6. Types from the local database

```bash
npm run demo:up              # if the local Supabase is not running (needs Docker)
npx supabase migration up    # applies the new migration locally
npm run gen:types
```

Commit the regenerated `src/lib/db.types.ts` separately: `chore(types): regenerate db types after <feature>`.

## 7. Staging and production

- After the merge, the Staging workflow applies the migration to the staging database.
- Production gets it only from the Release workflow, which the owner starts and approves (README,
  «Реліз у production»). Never run `supabase db push` against production. Remind the owner to run
  `npm run backup` before that release.
- The migration runs before the new site, and phones keep the old version for a while: keep it backward
  compatible (`supabase/CLAUDE.md`).
