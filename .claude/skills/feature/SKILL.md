---
name: feature
description: Build an h8-trainer feature or fix end to end - branch, data hooks, screens, translations in uk/en/ru, tests, browser check at phone width, commit in the project's style and a pull request. Use when the user asks to add, change or fix app behaviour that spans more than a one-line edit.
argument-hint: "[what to build]"
---

# Feature, end to end

## 0. Understand

- Read the README section of the feature (Ukrainian, `README.md`) and the files in `src/features/<name>/`.
- Check the product rules in `CLAUDE.md` (privacy, admin, opt-in). If the request conflicts with one, ask.
- Unclear behaviour (who sees it, what happens offline, which roles): ask before coding.

## 1. Branch

```bash
git switch main && git pull --ff-only && git switch -c feat/<slug>   # or fix/<slug>
```

## 2. Server side (if new data or rules are needed)

Follow `/db-migration`. Production gets migrations only through a release the owner starts.

## 3. Data layer: `src/features/<name>/api.ts`

Model: `src/features/body/api.ts`.

- `fetchX(...)` with `supabase!`, `if (error) throw error`, snake_case → camelCase mapping.
- `useX(id)` with a local key constant, `enabled: Boolean(supabase && id)` (demo mode has no client).
- `useSaveX()` mutation: `invalidateQueries` in `onSuccess`; toasts in the component.
- Admin queries: key must start with `'admin'` (kept out of the offline copy).
- Touching workouts (sets, exercises, finishing): go through `writeFns` in
  `src/features/workout/writes.ts`, never a direct `supabase` call from a component.
- Changing the shape of data that is already cached on phones: extend `upgradeCachedData` in
  `src/lib/queryClient.ts`, or bump `BUSTER` only if there is no other way (it drops queued writes).

## 4. UI

- New screen: named export in `src/features/<name>/XPage.tsx`, lazy route in `src/App.tsx`.
  Full-screen editors go outside `AppShell`. Nav: `src/components/layout/BottomNav.tsx` and
  `src/lib/navMatch.ts` (tabs stay lit on sub-pages).
- Behind a flag while unfinished: `src/lib/features.ts`.
- Reuse `src/components/common/*` (`PageHeader`, `EmptyState`, `Chip`, `SegmentedControl`, `SortableList`)
  and shadcn `src/components/ui/*`. Add new shadcn parts with the CLI, never over `drawer.tsx` or `sonner.tsx`.
- Forms: `useState` + `onSubmit(e: FormEvent)` + validators in `src/lib/`. Drawer forms mount only while
  open and reset via `key`. Long forms in drawers: `keyboardFill` so actions stay above the keyboard.
- Phone first: `max-w-md`, `dvh`, safe-area insets, `aria-label` on icon buttons.

## 5. Strings

Every new string goes into `src/i18n/locales/uk.json`, `en.json` and `ru.json` under the feature's
namespace, camelCase keys. Plurals: uk/ru `_one/_few/_many/_other`, en `_one/_other`. Russian must not
contain `і ї є ґ`. Dates and numbers via `intlLocale()`, `src/lib/dates.ts`, `src/lib/format.ts`.

## 6. Tests

- Pure logic: move it to `src/lib/<name>.ts` with `<name>.test.ts` next to it.
- Components: `*.test.tsx` next to the component; `vi.mock('@/lib/supabase')` (via `vi.hoisted`) before
  importing anything that imports an `api.ts`; mock `sonner` when asserting toasts.
- Database rules: `supabase/tests/db.test.ts`.

## 7. Check

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e
```

Then `/verify-mobile` for anything visible. Then run the matching reviewers on the diff:
`db-reviewer` (migrations), `i18n-reviewer` (strings), `cache-reviewer` (api.ts, writes, queryClient).

## 8. Commit and PR

- Commit: `feat(<scope>): <what the user gets>` (scope = feature folder: workout, exercises, admin, trainer,
  templates, plans, offline, i18n, ...). Body: why, then user-visible changes as `- ` bullets, wrapped at ~72.
- Update the README section if behaviour, RPCs or migrations changed.
- Ask before `git push`. Then `gh pr create` with a summary, a "How to test" list and the attribution line.
