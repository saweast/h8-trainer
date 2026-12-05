import type { SaveTemplateInput } from '@/features/templates/api'
import type { Language } from '@/i18n'

/**
 * Ready-made gym programs a user can copy to their own templates: each program becomes one
 * template per day plus a program that cycles through them. Exercises are catalog slugs
 * (src/data/exercise-catalog.json); weights are left empty so starting a template fills them in
 * from the athlete's last workout.
 */

export type Text = Record<Language, string>

export interface ExampleItem {
  slug: string
  sets: number
  reps: [min: number, max: number]
  restS: number
  /** Neighbours with the same number form a superset (src/lib/superset.ts). */
  superset?: number
  note?: Text
}

export interface ExampleTemplate {
  name: Text
  items: ExampleItem[]
}

export interface ExampleProgram {
  key: string
  name: Text
  /** Shown in the gallery and copied into every template's notes. */
  description: Text
  level: 'beginner' | 'intermediate'
  days: ExampleTemplate[]
}

const item = (slug: string, sets: number, min: number, max: number, restS: number, extra?: Pick<ExampleItem, 'superset' | 'note'>): ExampleItem => ({
  slug,
  sets,
  reps: [min, max],
  restS,
  ...extra,
})

const OR_PULL_UPS: Text = { uk: 'Або підтягування', en: 'Or pull-ups', ru: 'Или подтягивания' }
const PER_LEG: Text = { uk: 'Повтори на кожну ногу', en: 'Reps per leg', ru: 'Повторы на каждую ногу' }

export const TEMPLATE_EXAMPLES: ExampleProgram[] = [
  {
    key: 'full_body_2x',
    name: { uk: 'Все тіло · 2 рази на тиждень', en: 'Full body · 2× a week', ru: 'Всё тело · 2 раза в неделю' },
    description: {
      uk: 'Для старту: два різні тренування на все тіло, між ними 2–3 дні відпочинку (напр. пн і чт). Коли в усіх підходах виходить верхня межа повторів — додай вагу.',
      en: 'A starting point: two different full-body workouts with 2–3 rest days between them (e.g. Mon and Thu). Once every set reaches the top of the rep range, add weight.',
      ru: 'Для старта: две разные тренировки на всё тело, между ними 2–3 дня отдыха (напр. пн и чт). Когда во всех подходах получается верхняя граница повторов — добавь вес.',
    },
    level: 'beginner',
    days: [
      {
        name: { uk: 'Все тіло 2× · А', en: 'Full body 2× · A', ru: 'Всё тело 2× · А' },
        items: [
          item('back_squat', 3, 6, 8, 150),
          item('barbell_bench_press', 3, 6, 8, 150),
          item('seated_cable_row', 3, 8, 12, 120),
          item('lying_leg_curl', 3, 10, 12, 90),
          item('lateral_raise', 2, 12, 15, 60),
          item('cable_crunch', 3, 12, 15, 60),
        ],
      },
      {
        name: { uk: 'Все тіло 2× · Б', en: 'Full body 2× · B', ru: 'Всё тело 2× · Б' },
        items: [
          item('deadlift', 3, 5, 6, 180),
          item('overhead_press', 3, 6, 8, 150),
          item('lat_pulldown', 3, 8, 12, 120),
          item('leg_press', 3, 10, 12, 120),
          item('dumbbell_curl', 2, 10, 12, 60),
          item('triceps_pushdown', 2, 10, 12, 60),
        ],
      },
    ],
  },
  {
    key: 'full_body_3x',
    name: { uk: 'Все тіло · 3 рази на тиждень', en: 'Full body · 3× a week', ru: 'Всё тело · 3 раза в неделю' },
    description: {
      uk: 'Три різні тренування на все тіло через день (напр. пн, ср, пт). Кожна група м’язів працює тричі на тиждень. Коли в усіх підходах виходить верхня межа повторів — додай вагу.',
      en: 'Three different full-body workouts on alternate days (e.g. Mon, Wed, Fri). Every muscle group trains three times a week. Once every set reaches the top of the rep range, add weight.',
      ru: 'Три разные тренировки на всё тело через день (напр. пн, ср, пт). Каждая группа мышц работает трижды в неделю. Когда во всех подходах получается верхняя граница повторов — добавь вес.',
    },
    level: 'beginner',
    days: [
      {
        name: { uk: 'Все тіло 3× · А', en: 'Full body 3× · A', ru: 'Всё тело 3× · А' },
        items: [
          item('back_squat', 3, 5, 8, 150),
          item('barbell_bench_press', 3, 5, 8, 150),
          item('barbell_row', 3, 8, 10, 120),
          item('face_pull', 2, 12, 15, 60),
          item('hanging_leg_raise', 3, 8, 12, 60),
        ],
      },
      {
        name: { uk: 'Все тіло 3× · Б', en: 'Full body 3× · B', ru: 'Всё тело 3× · Б' },
        items: [
          item('romanian_deadlift', 3, 8, 10, 150),
          item('overhead_press', 3, 6, 8, 150),
          item('lat_pulldown', 3, 8, 12, 120, { note: OR_PULL_UPS }),
          item('bulgarian_split_squat', 2, 8, 10, 90, { note: PER_LEG }),
          item('dumbbell_curl', 2, 10, 12, 60),
          item('rope_pushdown', 2, 10, 12, 60),
        ],
      },
      {
        name: { uk: 'Все тіло 3× · В', en: 'Full body 3× · C', ru: 'Всё тело 3× · В' },
        items: [
          item('leg_press', 3, 10, 12, 120),
          item('incline_dumbbell_press', 3, 8, 12, 120),
          item('seated_cable_row', 3, 10, 12, 90),
          item('hip_thrust', 3, 8, 12, 120),
          item('lateral_raise', 3, 12, 15, 60),
          item('cable_crunch', 3, 12, 15, 60),
        ],
      },
    ],
  },
  {
    key: 'upper_lower',
    name: { uk: 'Верх / Низ · 2–3 рази на тиждень', en: 'Upper / Lower · 2–3× a week', ru: 'Верх / Низ · 2–3 раза в неделю' },
    description: {
      uk: 'Два тренування: верх тіла і ноги. При двох заняттях на тиждень — по одному кожного. При трьох програма сама чергує дні: верх-низ-верх, наступного тижня низ-верх-низ. Біцепс і трицепс — суперсетом.',
      en: 'Two workouts: upper body and legs. Training twice a week, do each once. Three times a week, the program alternates on its own: upper-lower-upper, then lower-upper-lower the next week. Biceps and triceps go as a superset.',
      ru: 'Две тренировки: верх тела и ноги. При двух занятиях в неделю — каждая по разу. При трёх программа сама чередует дни: верх-низ-верх, на следующей неделе низ-верх-низ. Бицепс и трицепс — суперсетом.',
    },
    level: 'intermediate',
    days: [
      {
        name: { uk: 'Верх', en: 'Upper', ru: 'Верх' },
        items: [
          item('barbell_bench_press', 4, 6, 8, 150),
          item('barbell_row', 4, 6, 8, 150),
          item('overhead_press', 3, 8, 10, 120),
          item('lat_pulldown', 3, 8, 12, 90),
          item('dumbbell_curl', 3, 10, 12, 60, { superset: 1 }),
          item('triceps_pushdown', 3, 10, 12, 60, { superset: 1 }),
        ],
      },
      {
        name: { uk: 'Низ', en: 'Lower', ru: 'Низ' },
        items: [
          item('back_squat', 4, 6, 8, 180),
          item('romanian_deadlift', 3, 8, 10, 150),
          item('leg_press', 3, 10, 12, 120),
          item('lying_leg_curl', 3, 10, 12, 90),
          item('standing_calf_raise', 3, 12, 15, 60),
          item('hanging_leg_raise', 3, 10, 15, 60),
        ],
      },
    ],
  },
  {
    key: 'push_pull_legs',
    name: { uk: 'Жим / Тяга / Ноги · 3 рази на тиждень', en: 'Push / Pull / Legs · 3× a week', ru: 'Жим / Тяга / Ноги · 3 раза в неделю' },
    description: {
      uk: 'Класичний спліт на три дні: груди, плечі й трицепс; спина й біцепс; ноги. Кожну групу м’язів тренуєш раз на тиждень, зате з більшим обсягом. Між днями — хоча б один день відпочинку.',
      en: 'The classic three-day split: chest, shoulders and triceps; back and biceps; legs. Each muscle group trains once a week with more volume. Leave at least one rest day between sessions.',
      ru: 'Классический сплит на три дня: грудь, плечи и трицепс; спина и бицепс; ноги. Каждую группу мышц тренируешь раз в неделю, зато с большим объёмом. Между днями — хотя бы один день отдыха.',
    },
    level: 'intermediate',
    days: [
      {
        name: { uk: 'Жим', en: 'Push', ru: 'Жим' },
        items: [
          item('barbell_bench_press', 4, 6, 8, 150),
          item('overhead_press', 3, 8, 10, 120),
          item('incline_dumbbell_press', 3, 8, 12, 90),
          item('lateral_raise', 3, 12, 15, 60),
          item('rope_pushdown', 3, 10, 12, 60),
          item('overhead_triceps_extension', 2, 10, 12, 60),
        ],
      },
      {
        name: { uk: 'Тяга', en: 'Pull', ru: 'Тяга' },
        items: [
          item('deadlift', 3, 5, 5, 180),
          item('pull_up', 3, 6, 10, 120, { note: { uk: 'Або тяга верхнього блока', en: 'Or lat pulldown', ru: 'Или тяга верхнего блока' } }),
          item('seated_cable_row', 3, 10, 12, 90),
          item('face_pull', 3, 12, 15, 60),
          item('barbell_curl', 3, 8, 12, 60),
          item('hammer_curl', 2, 10, 12, 60),
        ],
      },
      {
        name: { uk: 'Ноги', en: 'Legs', ru: 'Ноги' },
        items: [
          item('back_squat', 4, 6, 8, 180),
          item('romanian_deadlift', 3, 8, 10, 150),
          item('leg_press', 3, 10, 12, 120),
          item('leg_extension', 2, 12, 15, 60),
          item('lying_leg_curl', 2, 10, 12, 60),
          item('standing_calf_raise', 3, 12, 15, 60),
        ],
      },
    ],
  },
  {
    key: 'machines_db',
    name: { uk: 'Тренажери й гантелі · 2–3 рази на тиждень', en: 'Machines & dumbbells · 2–3× a week', ru: 'Тренажёры и гантели · 2–3 раза в неделю' },
    description: {
      uk: 'Для перших місяців у залі без штанги: два тренування на все тіло на тренажерах і з гантелями. Чергуй А і Б два або три рази на тиждень — програма підкаже, який день наступний.',
      en: 'For your first months in the gym, no barbell needed: two full-body workouts on machines and dumbbells. Alternate A and B two or three times a week — the program tells you which day is next.',
      ru: 'Для первых месяцев в зале без штанги: две тренировки на всё тело на тренажёрах и с гантелями. Чередуй А и Б два или три раза в неделю — программа подскажет, какой день следующий.',
    },
    level: 'beginner',
    days: [
      {
        name: { uk: 'Тренажери · А', en: 'Machines · A', ru: 'Тренажёры · А' },
        items: [
          item('leg_press', 3, 10, 12, 120),
          item('machine_chest_press', 3, 10, 12, 90),
          item('lat_pulldown', 3, 10, 12, 90),
          item('seated_leg_curl', 3, 10, 12, 60),
          item('machine_shoulder_press', 2, 10, 12, 90),
          item('machine_crunch', 3, 12, 15, 60),
        ],
      },
      {
        name: { uk: 'Тренажери · Б', en: 'Machines · B', ru: 'Тренажёры · Б' },
        items: [
          item('goblet_squat', 3, 10, 12, 90),
          item('dumbbell_bench_press', 3, 8, 12, 90),
          item('seated_cable_row', 3, 10, 12, 90),
          item('back_extension', 3, 12, 15, 60),
          item('lateral_raise', 2, 12, 15, 60),
          item('cable_crunch', 3, 12, 15, 60),
        ],
      },
    ],
  },
]

/**
 * What to save for an example: one template per day (in the given language, exercises resolved
 * from catalog slugs to this database's ids) and the program's name. Throws on an unknown slug.
 */
export function exampleToSaveInputs(
  program: ExampleProgram,
  lang: Language,
  idBySlug: ReadonlyMap<string, string>,
): { programName: string; templates: SaveTemplateInput[] } {
  return {
    programName: program.name[lang],
    templates: program.days.map((day) => ({
      id: null,
      name: day.name[lang],
      notes: program.description[lang],
      items: day.items.map((i) => {
        const exerciseId = idBySlug.get(i.slug)
        if (!exerciseId) throw new Error(`Unknown exercise: ${i.slug}`)
        return {
          exerciseId,
          targetSets: i.sets,
          targetRepsMin: i.reps[0],
          targetRepsMax: i.reps[1],
          targetWeightKg: null,
          restS: i.restS,
          notes: i.note?.[lang] ?? null,
          sets: null,
          superset: i.superset ?? null,
        }
      }),
    })),
  }
}
