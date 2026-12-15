# h8-trainer

Workout logging PWA for athletes and their trainers, plus an admin area. Prod: https://h8-trainer.com
(Cloudflare, released by hand from `main` with the Release workflow, after the owner approves it). Staging: https://staging.h8-trainer.com (Cloudflare, its own Supabase
project with made-up data). The browser talks to Supabase Postgres directly, so **RLS is the
whole backend**. UI language: Ukrainian by default, English, and Russian (offered only on devices that
list Russian). `README.md` (Ukrainian) holds the domain notes per feature: read the matching section
before changing a feature.

Stack: Vite 8, React 19, TypeScript 7, react-router 7, TanStack Query 5 (persisted offline),
Supabase JS, i18next, Tailwind v4 + shadcn (`radix-nova`), vaul drawers, sonner toasts, recharts,
dnd-kit. Tests: Vitest (jsdom) + PGlite for the database, Playwright smoke tests at phone size. Lint: oxlint.

## Commands

| Command | What |
| --- | --- |
| `npm run dev` | Vite dev server (no `.env.local` = in-app demo mode, `supabase` is `null`) |
| `npm run lint` | oxlint |
| `npm run typecheck` | `tsc -b` (app, vite config, scripts and DB tests) |
| `npm test` | all Vitest suites, including `supabase/tests/db.test.ts` (every migration in PGlite) |
| `npm run test:e2e` | Playwright smoke tests in `e2e/` at 375 × 812 in demo mode (starts its own dev server on port 5176; first run locally: `npx playwright install chromium`) |
| `npm run build` | typecheck + Vite build + `dist/sw.js` |
| `npm run build:staging` | the staging site (`vite --mode staging`); fails without staging keys or with production ones |
| `npm run gen:seed` | regenerate the catalog seed migration from `src/data/exercise-catalog.json` |
| `npm run media -- --only=<slug>` | download and convert exercise photos |
| `npm run gen:types` | regenerate `src/lib/db.types.ts` from the **local** Docker database (`demo:up`, then `npx supabase migration up`) |
| `npm run backup` | copy the production database to `~/h8-backups` (Docker + `supabase login`); the owner runs it before a release with migrations |
| `npm run staging:seed` | reset the staging test people (runs in GitHub, workflow "Staging data") |
| `npm run demo:*` | demo videos against a local Docker Supabase (see `/demo-video`) |

Before every commit: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e` (same as CI in
`.github/workflows/ci.yml`).

## Layout

- `src/App.tsx`: every route. Screens are lazy-loaded named exports
  (`lazy(() => import(...).then((m) => ({ default: m.X })))`). Full-screen editors (`workout/:id`,
  `templates/:id`, `programs/:id`, `plans/:id`, `group/:id`) sit outside `AppShell`. `admin/*` is behind
  `RequireAdmin`; the database checks `is_admin` again.
- `src/features/<name>/`: screens, drawers and one `api.ts` per feature.
- `src/pages/`: top-level tab screens. `src/components/{ui,common,layout}`: shadcn, shared, shell/nav.
- `src/lib/`: pure domain logic with a `*.test.ts` next to each file, plus infrastructure
  (`supabase.ts`, `queryClient.ts`, `storage.ts`, `features.ts` flags, `useKeyboardViewport.ts`).
- `src/data/`: exercise catalog, media map, guides per language, ready-made templates.
- `src/i18n/locales/{uk,en,ru}.json`: UI strings. `supabase/migrations/`: schema (see `supabase/CLAUDE.md`).
- `sw/service-worker.js`: template for `dist/sw.js` (built by the `offlineShell` plugin in `vite.config.ts`).
- `scripts/`: seed/media generators and the demo-video recorder.
- `e2e/`: Playwright smoke tests (`playwright.config.ts`): phone viewport, demo mode, role/name locators,
  UI strings read from the locale files through `t()` in `e2e/fixtures.ts`.

## Code conventions

- No semicolons, single quotes, 2 spaces, `@/` imports, `import type` for types
  (`verbatimModuleSyntax`), no enums or namespaces (`erasableSyntaxOnly`): use `as const` arrays.
- Components PascalCase with named exports; hooks `useX.ts`; lib files camelCase.
- Data: in `features/<x>/api.ts`, a `fetchX` function plus `useX` / `useSaveX` hooks. Query keys are local
  constants (`const bodyKey = (id) => ['body-measurements', id] as const`). Queries use
  `enabled: Boolean(supabase && id)` and call `supabase!`. Throw Supabase errors (`if (error) throw error`).
  Map snake_case rows to hand-written camelCase types; use `Tables<>` / `TablesInsert<>` from `db.types.ts`.
  Mutations invalidate in `onSuccess`; `toast.success/error(t(...))` from sonner. Model: `src/features/body/api.ts`.
- Forms use `useState` + `onSubmit(e: FormEvent)` + validators from `src/lib/`.
  A form inside a `<Drawer>` mounts only while open and is reset with `key`.
- State: React Query + contexts (`authContext`, `modeContext`). No global store.
- localStorage keys start with `h8.` and go through `src/lib/storage.ts`.
- Mobile first: `max-w-md` layouts, `dvh`, `env(safe-area-inset-*)`, `useKeyboardViewport`. Icon-only
  controls get `aria-label`.
- Comments are plain English and explain *why* (gym and offline cases), not what.
- Tests sit next to the code (`*.test.ts(x)`). Component tests mock `@/lib/supabase` before importing an `api.ts`.

## Must know (things that broke before or break prod)

- **Generated files, never hand-edit:** `src/lib/db.types.ts` (`gen:types`),
  `supabase/migrations/20261104000004_seed_exercises.sql` (`gen:seed`), `public/exercise-photos/**`
  (`media`), `dist/**`. A hook blocks these.
- **Migrations:** never edit one that is already on `main` (staging applies it at once, production at the next
  release); add a new one. Rules in `supabase/CLAUDE.md`, workflow in `/db-migration`. A migration must keep
  the previous app version working: it runs before the new site, and phones update later. `git push` needs
  the user's OK.
- **Releases** (`.github/workflows/release.yml`): pushes to `main` never reach production. The owner starts
  Actions → Release and approves it in the `production` environment; it then runs the CI checks, the
  migrations (`PRODUCTION_DB_URL`, checked by `scripts/production-guard.mjs`), the site on Cloudflare
  (`wrangler.production.jsonc`) and a `vYYYY.MM.DD` tag. Never run `supabase db push` against production or
  `wrangler deploy` with that file from here. Backups (`npm run backup`) stay on the owner's computer: never in
  CI or as an artifact (the repository is public).
- **Rollback** (`.github/workflows/rollback.yml`, started and approved by the owner): builds an earlier release
  tag again and publishes only the site, so the previous version must work with the newer database and with
  data the newer version cached on phones. `version.json` on the site, written by both workflows, is the only
  reliable record of what is live (`scripts/release/versions.mjs`): GitHub's deployment list names the commit of
  `main` the workflow ran on.
- **Offline cache** (`src/lib/queryClient.ts`, localStorage `h8.query-cache`): changing the shape of cached
  data needs `upgradeCachedData` (added fields) or a `BUSTER` bump (which also drops queued writes). Maps and
  Sets survive only through the `FORMAT` encoding. Query keys starting with `admin` are never persisted.
- **Workout writes** go through `writeFns` in `src/features/workout/writes.ts` (key `['workout-write', kind]`)
  or they are lost offline. Never rename a kind: phones may hold queued writes with the old name.
- **Service worker** runs only in production builds and updates on the next launch. Check offline with
  `npm run build && npm run preview`, not `dev`.
- `src/components/ui/drawer.tsx` and `sonner.tsx` are customised (iOS scroll lock, `keyboardFill`).
  Do not overwrite them with `shadcn add`.
- **Staging** (`.github/workflows/staging.yml`): after CI passes on `main`, migrations go to the staging
  database, then the site to Cloudflare (`wrangler.jsonc`). `scripts/staging-guard.mjs` refuses the
  production project; never weaken it. Staging-only UI goes behind `isStaging` (`src/lib/appEnv.ts`), files
  that replace `public/` ones live in `staging/`. `.env.local` must hold staging keys, never production.
  Test people (`*@demo.h8`) are reset by the "Staging data" workflow (`scripts/staging/seed.mjs`); their
  history is the demo-video seed, so a change in `scripts/demo/seed.mjs` shows up in both. "Staging keep awake"
  signs in as one of them every day so that Supabase does not pause the project (`scripts/staging/keep-awake.mjs`).
- Demo mode: `supabase` is `null` without env vars; every query must stay behind an `enabled` guard.
- Feature flags in `src/lib/features.ts`: `isStaging` shows a feature on staging only, `true` also to clients with the
  next release (achievements and leaderboards are currently staging only).
- `index.html` keeps static links to `/terms.html` and `/privacy.html` (Google OAuth brand check reads them).
- `base` is `/` (custom domain). **A missing file is not a 404:** Cloudflare answers it with `index.html` and status
  200 (deep links need that), so check the content type before caching a response (`sw/service-worker.js`).
- **Response headers** (`scripts/site-headers.mjs` → `dist/_headers`): a new outside address (script, image, request,
  frame) must be added to its Content-Security-Policy, or browsers block it on the published site only: the dev server
  and e2e don't send these headers. Never add `_headers` to `public/` or `staging/`, or a long cache for `/assets/*`.
  Phones keep the headers `index.html` was saved with.
- i18n: every key in all three locales. uk/ru plurals `_one/_few/_many/_other`, en `_one/_other`. The Russian
  file must not contain Ukrainian letters. A Stop hook checks key parity.

## Product rules (decided with the owner)

- Privacy first: no e-mail addresses anywhere in the admin UI or admin CSV, only name + avatar.
- The admin never changes users' records (merging exercises was removed in migration 26). Admin actions are
  limited to the trainer switch and trainer requests, blocking / unblocking / deleting accounts, and
  announcements. Admin RPCs are `public.admin_*`, check `private.is_admin()` and log to `admin_actions`.
  Data quality and custom exercises are read-only reports: the owner or trainer fixes the data.
- A genuinely new exercise goes into the catalog via `src/data/exercise-catalog.json` in the repo (the admin
  page prepares the JSON entry), never by promoting a row in the database.
- "Active user" means both: opened the app (daily activity) and trained (from `workouts`).
- Users export their own data from Profile; trainers export their clients'.
- Leaderboards are opt-in (off by default), show name + avatar only, body weight only as a weight class.
- Achievements are awarded retroactively (marked seen), never revoked when data is edited. Streaks are weekly.

## Workflow

- One feature or fix = one branch from `main` (`feat/<slug>`, `fix/<slug>`, `chore/<slug>`) = one PR.
- Conventional Commits with a scope: `feat(workout): continue a finished workout within 3 hours`. The subject
  says what the user gets, in plain English. The body explains *why* and lists user-visible changes as
  bullets. Regenerated types get their own `chore(types): …` commit.
- Check UI changes in the browser at phone width (375 × 812) before calling them done: `/verify-mobile`.
- Update the README section of a feature when its behaviour or RPCs change.

## Project skills and agents

- Skills: `/feature` (end-to-end change), `/db-migration`, `/verify-mobile`, `/exercise-catalog`, `/demo-video`.
- Read-only reviewers in `.claude/agents/`: `db-reviewer` (migrations, RLS, privacy), `i18n-reviewer`
  (strings and locales), `cache-reviewer` (offline cache and workout writes). Run the matching ones on a
  diff before opening a PR.
