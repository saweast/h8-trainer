import type { CatalogExercise, Equipment, MuscleGroup } from '@/data/exercises'

// Name matching ---------------------------------------------------------------------------------

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i',
  й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh',
  ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ё: 'io', ы: 'y', э: 'e', ъ: '',
}

/** Cyrillic letters spelled in Latin (Ukrainian national transliteration, simplified). */
function toLatin(text: string): string {
  return [...text].map((ch) => TRANSLIT[ch] ?? ch).join('')
}

/** Lower case, «ё» as «е», no apostrophes, quotes or punctuation, single spaces. */
export function normalizeName(name: string): string {
  return name
    .toLocaleLowerCase('uk')
    .replaceAll('ё', 'е')
    .replace(/[’'ʼ`"«»]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function bigrams(text: string): Map<string, number> {
  const s = toLatin(text).replace(/ /g, '')
  const grams = new Map<string, number>()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    grams.set(g, (grams.get(g) ?? 0) + 1)
  }
  return grams
}

/**
 * Sørensen–Dice similarity of character pairs (0…1), ignoring case, spaces and punctuation.
 * Both names are compared in Latin spelling, so "хаммер" and "Hammer" count as alike.
 */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a)
  const nb = normalizeName(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  const ga = bigrams(na)
  const gb = bigrams(nb)
  let total = 0
  let shared = 0
  for (const n of ga.values()) total += n
  for (const n of gb.values()) total += n
  for (const [g, n] of ga) shared += Math.min(n, gb.get(g) ?? 0)
  return total ? (2 * shared) / total : 0
}

export interface CatalogMatch {
  exercise: CatalogExercise
  score: number
}

/** Same muscle group nudges a match up; a different one down. */
const MUSCLE_BONUS = 0.1
export const MATCH_THRESHOLD = 0.5

/** The catalog exercises a custom one most likely duplicates, best first (by any of the catalog names). */
export function catalogMatches(
  custom: { name: string; muscleGroup: string },
  catalog: CatalogExercise[],
  limit = 3,
): CatalogMatch[] {
  return catalog
    .map((exercise) => {
      const base = Math.max(...[exercise.uk, exercise.en, exercise.ru].map((n) => nameSimilarity(custom.name, n)))
      const score = Math.min(1, base + (exercise.muscle === custom.muscleGroup ? MUSCLE_BONUS : -MUSCLE_BONUS))
      return { exercise, score }
    })
    .filter((m) => m.score >= MATCH_THRESHOLD)
    .sort((a, b) => b.score - a.score || a.exercise.uk.localeCompare(b.exercise.uk, 'uk'))
    .slice(0, limit)
}

export const DUPLICATE_THRESHOLD = 0.75

/**
 * Custom exercises that look like the same thing: names at least 75% alike (so "Hammer жим" and
 * "хаммер жим!" pair up) and the same muscle group. Linked transitively; only groups of two or more.
 */
export function duplicateGroups<T extends { id: string; name: string; muscleGroup?: string }>(customs: T[]): T[][] {
  const parent = customs.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < customs.length; i++) {
    for (let j = i + 1; j < customs.length; j++) {
      const a = customs[i]
      const b = customs[j]
      if (a.muscleGroup !== b.muscleGroup) continue
      if (nameSimilarity(a.name, b.name) >= DUPLICATE_THRESHOLD) parent[find(j)] = find(i)
    }
  }
  const groups = new Map<number, T[]>()
  customs.forEach((c, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), c]))
  return [...groups.values()].filter((g) => g.length > 1)
}

// Catalog entries --------------------------------------------------------------------------------


/** A catalog slug ("hammer_incline_press") from an English or Ukrainian name: a–z, 0–9 and _, 2–60 chars. */
export function slugify(name: string): string {
  return toLatin(normalizeName(name))
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
    .replace(/_+$/g, '')
}

export const SLUG_PATTERN = /^[a-z0-9_]{2,60}$/

/** One line in the format of src/data/exercise-catalog.json (with the trailing comma). */
export function catalogJsonLine(entry: CatalogExercise): string {
  const fields = [
    ['slug', entry.slug],
    ['muscle', entry.muscle],
    ['equipment', entry.equipment],
    ['uk', entry.uk],
    ['en', entry.en],
    ['ru', entry.ru],
  ] as const
  return `  { ${fields.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} },`
}

// Mirrors defaultsFor() in scripts/gen-exercise-seed.mjs (a test keeps them in step).
const WEIGHT_STEP: Record<Equipment, number> = { machine: 5, cable: 5, barbell: 2.5, dumbbell: 2, bodyweight: 2.5, other: 2.5 }

export function catalogDefaults(entry: { muscle: MuscleGroup; equipment: Equipment }): { weightStepKg: number; restS: number } {
  const restS = entry.muscle === 'core' ? 60 : entry.equipment === 'barbell' ? 120 : 90
  return { weightStepKg: WEIGHT_STEP[entry.equipment] ?? 2.5, restS }
}

/** SQL for a new migration that adds the entry to an existing database (the seed migration only runs once). */
export function catalogInsertSql(entry: CatalogExercise): string {
  const q = (s: string) => `'${s.replaceAll("'", "''")}'`
  const d = catalogDefaults(entry)
  return [
    'insert into public.exercises (slug, name, muscle_group, equipment, weight_step_kg, default_rest_s) values',
    `  (${q(entry.slug)}, ${q(entry.en)}, ${q(entry.muscle)}, ${q(entry.equipment)}, ${d.weightStepKg}, ${d.restS})`,
    'on conflict (slug) do nothing;',
  ].join('\n')
}
