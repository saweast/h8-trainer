---
name: exercise-catalog
description: Add or change an exercise in the h8-trainer built-in catalog - catalog JSON, photos, guides in uk/en/ru, regenerated seed and a delta migration so production gets the change. Use when the user asks to add, rename or fix a catalog exercise, or turns a user's custom exercise into a catalog one.
argument-hint: "[exercise name or slug]"
---

# Catalog exercise

`src/data/exercise-catalog.json` is the single source of truth: the app reads names from it by slug, and the
database rows come from it. The admin "custom exercises" page can prepare a JSON entry for a user's exercise.

## 1. Catalog entry

Add or edit an object in `src/data/exercise-catalog.json`:

```json
{ "slug": "barbell_bench_press", "muscle": "chest", "equipment": "barbell",
  "uk": "Жим штанги лежачи", "en": "Barbell bench press", "ru": "Жим штанги лёжа" }
```

- `slug`: `^[a-z0-9_]{2,60}$`, unique, never renamed once shipped (workouts reference the row).
- `muscle` / `equipment`: one of the existing values (`MUSCLE_GROUPS` and `EQUIPMENT` in `src/data/exercises.ts`).
- Defaults (weight step, rest) come from `defaultsFor()` in `scripts/gen-exercise-seed.mjs`.

## 2. Photos and muscles

Add the slug to `src/data/exercise-media.json`: `source` (a folder of
[free-exercise-db](https://github.com/yuhonas/free-exercise-db) at the pinned commit), `images`, `primary`
and `secondary` muscles, optional `video` `{ id, channel }`. Then:

```bash
npm run media -- --only=<slug>
```

This writes `public/exercise-photos/<slug>/{start,end,thumb}.webp`. Never edit those files by hand.

## 3. Guides

Add the same key to `src/data/exercise-guides/uk.json`, `en.json` and `ru.json`
(`summary`, `steps`, `tips`). Russian without `і ї є ґ`.

## 4. Seed + delta migration

```bash
npm run gen:seed
```

This regenerates `supabase/migrations/20261104000004_seed_exercises.sql`, which fresh databases and the
PGlite tests use. **Production already ran that migration, so it will not see the change.** Add a new
migration with `/db-migration` naming rules, e.g. `<date><nnnnnn>_catalog_<slug>.sql`, containing only the
new or changed rows, copied from the generated file:

```sql
-- h8-trainer: catalog: add <English name> (<slug>).
insert into public.exercises (slug, name, muscle_group, equipment, weight_step_kg, default_rest_s) values
  ('<slug>', '<English name>', '<muscle>', '<equipment>', <step>, <rest>)
on conflict (slug) do update set
  name = excluded.name,
  muscle_group = excluded.muscle_group,
  equipment = excluded.equipment,
  weight_step_kg = excluded.weight_step_kg,
  default_rest_s = excluded.default_rest_s;
```

## 5. Check

```bash
npx vitest run scripts/exercise-media.test.ts scripts/catalog-defaults.test.ts src/i18n supabase/tests/db.test.ts
```

Then `/verify-mobile` on the exercises page and the exercise guide. Commit as
`feat(exercises): <name> in the catalog`. Production gets it with the next release, which the owner starts (Actions → Release).
