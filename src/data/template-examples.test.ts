import { describe, expect, it } from 'vitest'
import { toBlocks } from '@/lib/superset'
import { EXERCISE_CATALOG } from './exercises'
import { TEMPLATE_EXAMPLES, exampleToSaveInputs } from './template-examples'

const catalogSlugs = new Set(EXERCISE_CATALOG.map((e) => e.slug))
const langs = ['uk', 'en', 'ru'] as const

describe('template examples', () => {
  it('offers at least four programs with unique keys and template names', () => {
    expect(TEMPLATE_EXAMPLES.length).toBeGreaterThanOrEqual(4)
    expect(new Set(TEMPLATE_EXAMPLES.map((p) => p.key)).size).toBe(TEMPLATE_EXAMPLES.length)
    for (const lang of langs) {
      const names = TEMPLATE_EXAMPLES.flatMap((p) => p.days.map((d) => d.name[lang]))
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('stays within what the database accepts', () => {
    for (const p of TEMPLATE_EXAMPLES) {
      expect(p.days.length).toBeGreaterThanOrEqual(2)
      expect(p.days.length).toBeLessThanOrEqual(3)
      for (const lang of langs) {
        expect(p.name[lang].trim().length).toBeGreaterThan(0)
        expect(p.name[lang].length).toBeLessThanOrEqual(80)
        expect(p.description[lang].length).toBeLessThanOrEqual(1000)
      }
      for (const day of p.days) {
        for (const lang of langs) expect(day.name[lang].length).toBeLessThanOrEqual(80)
        expect(day.items.length).toBeGreaterThan(0)
        for (const it of day.items) {
          expect(catalogSlugs, it.slug).toContain(it.slug)
          expect(it.sets).toBeGreaterThanOrEqual(1)
          expect(it.sets).toBeLessThanOrEqual(20)
          expect(it.reps[0]).toBeGreaterThanOrEqual(1)
          expect(it.reps[0]).toBeLessThanOrEqual(it.reps[1])
          expect(it.reps[1]).toBeLessThanOrEqual(100)
          expect(it.restS).toBeGreaterThanOrEqual(0)
          expect(it.restS).toBeLessThanOrEqual(1800)
          for (const lang of langs) expect((it.note?.[lang] ?? '').length).toBeLessThanOrEqual(300)
        }
      }
    }
  })

  it('only marks real supersets: two or more neighbours sharing a number', () => {
    for (const day of TEMPLATE_EXAMPLES.flatMap((p) => p.days)) {
      const items = day.items.map((i) => ({ superset: i.superset ?? null }))
      const marked = items.filter((i) => i.superset !== null).length
      const inSupersets = toBlocks(items).reduce((n, b) => n + (b.kind === 'superset' ? b.items.length : 0), 0)
      expect(inSupersets, day.name.en).toBe(marked)
    }
  })

  it('turns a program into templates in the chosen language with this database’s ids', () => {
    const program = TEMPLATE_EXAMPLES.find((p) => p.key === 'upper_lower')!
    const idBySlug = new Map(EXERCISE_CATALOG.map((e) => [e.slug, `id-${e.slug}`]))
    const { programName, templates } = exampleToSaveInputs(program, 'uk', idBySlug)

    expect(programName).toBe(program.name.uk)
    expect(templates.map((t) => t.name)).toEqual(['Верх', 'Низ'])
    expect(templates[0].id).toBeNull()
    expect(templates[0].notes).toBe(program.description.uk)
    expect(templates[0].items[0]).toEqual({
      exerciseId: 'id-barbell_bench_press',
      targetSets: 4,
      targetRepsMin: 6,
      targetRepsMax: 8,
      targetWeightKg: null,
      restS: 150,
      notes: null,
      sets: null,
      superset: null,
    })
    expect(templates[0].items.filter((i) => i.superset === 1)).toHaveLength(2)

    const en = exampleToSaveInputs(TEMPLATE_EXAMPLES.find((p) => p.key === 'full_body_3x')!, 'en', idBySlug)
    expect(en.templates[1].items.find((i) => i.exerciseId === 'id-lat_pulldown')?.notes).toBe('Or pull-ups')
  })

  it('refuses an exercise missing from the database', () => {
    expect(() => exampleToSaveInputs(TEMPLATE_EXAMPLES[0], 'en', new Map())).toThrow(/Unknown exercise: back_squat/)
  })
})
