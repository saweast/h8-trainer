import { describe, expect, it } from 'vitest'
import { EXERCISE_CATALOG, type CatalogExercise } from '@/data/exercises'
import {
  catalogInsertSql,
  catalogJsonLine,
  catalogMatches,
  duplicateGroups,
  nameSimilarity,
  normalizeName,
  slugify,
  SLUG_PATTERN,
} from './exerciseMatch'

describe('normalizeName', () => {
  it('drops case, apostrophes and punctuation', () => {
    expect(normalizeName('  Жим «Хаммер» — під кутом! ')).toBe('жим хаммер під кутом')
    expect(normalizeName("Розведення п'ятами")).toBe('розведення пятами')
  })
})

describe('nameSimilarity', () => {
  it('scores identical names 1 and unrelated ones low', () => {
    expect(nameSimilarity('Жим штанги лежачи', 'жим  штанги, лежачи')).toBe(1)
    expect(nameSimilarity('Жим штанги лежачи', 'Жим штанги лежачи вузьким хватом')).toBeGreaterThan(0.6)
    expect(nameSimilarity('Жим штанги лежачи', 'Підтягування')).toBeLessThan(0.2)
    expect(nameSimilarity('', 'x')).toBe(0)
  })
})

describe('catalogMatches', () => {
  it('finds the catalog exercise a custom one duplicates, preferring the same muscle group', () => {
    const matches = catalogMatches({ name: 'жим штанги лежачи', muscleGroup: 'chest' }, EXERCISE_CATALOG)
    expect(matches[0].exercise.slug).toBe('barbell_bench_press')
    expect(matches[0].score).toBe(1)
  })

  it('matches English names too', () => {
    expect(catalogMatches({ name: 'Lat pulldown', muscleGroup: 'back' }, EXERCISE_CATALOG)[0].exercise.slug).toBe('lat_pulldown')
  })

  it('returns nothing for a genuinely new exercise', () => {
    expect(catalogMatches({ name: 'Махи гирею однією рукою стоячи на босу', muscleGroup: 'other' }, EXERCISE_CATALOG)).toEqual([])
  })
})

describe('duplicateGroups', () => {
  it('groups look-alike custom exercises of the same muscle group', () => {
    const groups = duplicateGroups([
      { id: '1', name: 'Хаммер жим під кутом', muscleGroup: 'chest' },
      { id: '2', name: 'хаммер  жим під кутом!', muscleGroup: 'chest' },
      { id: '3', name: 'Hammer жим під кутом', muscleGroup: 'chest' },
      { id: '4', name: 'Тяга Т-грифа', muscleGroup: 'back' },
      { id: '5', name: 'Хаммер жим під кутом', muscleGroup: 'shoulders' },
    ])
    expect(groups.map((g) => g.map((c) => c.id))).toEqual([['1', '2', '3']])
  })
})

describe('slugify', () => {
  it('makes a catalog slug from English or Ukrainian names', () => {
    expect(slugify('Hammer incline press')).toBe('hammer_incline_press')
    expect(slugify('Жим Хаммер під кутом')).toBe('zhym_khammer_pid_kutom')
    expect(slugify('Т-гриф тяга')).toBe('t_hryf_tiaha')
    expect(SLUG_PATTERN.test(slugify('Жим Хаммер під кутом'))).toBe(true)
  })
})

describe('catalog entries', () => {
  const entry: CatalogExercise = { slug: 'hammer_press', muscle: 'chest', equipment: 'machine', uk: "Жим «Хаммер» п'ятий", en: 'Hammer press', ru: 'Жим «Хаммер»' }

  it('writes a line in the catalog file format', () => {
    expect(catalogJsonLine(entry)).toBe(
      '  { "slug": "hammer_press", "muscle": "chest", "equipment": "machine", "uk": "Жим «Хаммер» п\'ятий", "en": "Hammer press", "ru": "Жим «Хаммер»" },',
    )
    expect(JSON.parse(catalogJsonLine(entry).trim().replace(/,$/, ''))).toEqual(entry)
  })

  it('writes an insert for a new migration with the seed defaults', () => {
    expect(catalogInsertSql({ ...entry, en: "Farmer's press" })).toBe(
      [
        'insert into public.exercises (slug, name, muscle_group, equipment, weight_step_kg, default_rest_s) values',
        "  ('hammer_press', 'Farmer''s press', 'chest', 'machine', 5, 90)",
        'on conflict (slug) do nothing;',
      ].join('\n'),
    )
  })
})
