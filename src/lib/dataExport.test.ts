import { describe, expect, it } from 'vitest'
import type { BodyEntry } from './body'
import { bodyRows, exportFileName, workoutSetRows, type ExportSet, type ExportWorkout } from './dataExport'

const set = (position: number, over: Partial<ExportSet> = {}): ExportSet => ({
  position,
  weightKg: 60,
  reps: 10,
  isWarmup: false,
  isDrop: false,
  rpe: null,
  completedAt: '2026-11-30T10:05:00Z',
  ...over,
})

const opts = {
  athleteUserId: 'me',
  exerciseName: (e: { slug: string | null; name: string }) => (e.slug ? `[${e.slug}]` : e.name),
  untitled: 'Тренування',
  loggedBySelf: 'сам',
  loggedByTrainer: 'тренер',
}

describe('workoutSetRows', () => {
  const later: ExportWorkout = {
    id: 'w2',
    title: 'Спина',
    startedAt: new Date(2026, 10, 30, 18, 0).toISOString(),
    finishedAt: new Date(2026, 10, 30, 19, 5).toISOString(),
    notes: null,
    createdBy: 'coach',
    exercises: [{ position: 0, notes: null, exercise: { slug: 'pull_up', name: 'Pull-up' }, sets: [set(0, { weightKg: 0, reps: 8 })] }],
  }
  const earlier: ExportWorkout = {
    id: 'w1',
    title: '',
    startedAt: new Date(2026, 10, 28, 9, 30).toISOString(),
    finishedAt: new Date(2026, 10, 28, 10, 40).toISOString(),
    notes: 'добре',
    createdBy: 'me',
    exercises: [
      {
        position: 1,
        notes: null,
        exercise: { slug: null, name: 'Мій тренажер' },
        sets: [set(0)],
      },
      {
        position: 0,
        notes: 'сидіння 4',
        exercise: { slug: 'barbell_bench_press', name: 'Bench' },
        sets: [
          set(3, { weightKg: 80, reps: 6, rpe: 10 }),
          set(0, { isWarmup: true, weightKg: 40 }),
          set(1, { weightKg: 80, reps: 8 }),
          set(4, { isDrop: true, weightKg: 60, reps: 6 }),
          set(5, { isDrop: true, weightKg: 40, reps: 8 }),
          set(6, { completedAt: null }),
        ],
      },
    ],
  }

  it('writes one row per completed set, oldest workout and first exercise first', () => {
    const rows = workoutSetRows([later, earlier], opts)
    expect(rows.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7]])).toEqual([
      ['2026-11-28', '09:30', '10:40', 'Тренування', '[barbell_bench_press]', 'W1', 40, 10],
      ['2026-11-28', '09:30', '10:40', 'Тренування', '[barbell_bench_press]', '1', 80, 8],
      ['2026-11-28', '09:30', '10:40', 'Тренування', '[barbell_bench_press]', '2', 80, 6],
      ['2026-11-28', '09:30', '10:40', 'Тренування', '[barbell_bench_press]', '2a', 60, 6],
      ['2026-11-28', '09:30', '10:40', 'Тренування', '[barbell_bench_press]', '2b', 40, 8],
      ['2026-11-28', '09:30', '10:40', 'Тренування', 'Мій тренажер', '1', 60, 10],
      ['2026-11-30', '18:00', '19:05', 'Спина', '[pull_up]', '1', 0, 8],
    ])
  })

  it('flags warm-ups, drops and failure sets and keeps notes and who logged it', () => {
    const rows = workoutSetRows([earlier, later], opts)
    // warm-up, drop, failure flags
    expect(rows[0].slice(8, 11)).toEqual([true, false, false])
    expect(rows[2].slice(8, 11)).toEqual([false, false, true])
    expect(rows[3].slice(8, 11)).toEqual([false, true, false])
    expect(rows[0].slice(11)).toEqual(['сидіння 4', 'добре', 'сам'])
    expect(rows.at(-1)!.at(-1)).toBe('тренер')
  })

  it('treats everything as the trainer’s for a client without an account', () => {
    expect(workoutSetRows([earlier], { ...opts, athleteUserId: null }).every((r) => r.at(-1) === 'тренер')).toBe(true)
  })

  it('skips unfinished workouts', () => {
    expect(workoutSetRows([{ ...later, finishedAt: null }], opts)).toEqual([])
  })
})

describe('bodyRows', () => {
  it('writes measurements oldest first with empty cells for missing metrics', () => {
    const entry = (measuredAt: string, weightKg: number | null, notes: string | null = null): BodyEntry => ({
      id: measuredAt,
      measuredAt,
      notes,
      weightKg,
      bodyFatPct: null,
      chestCm: null,
      waistCm: 80,
      hipsCm: null,
      armCm: null,
      thighCm: null,
    })
    expect(bodyRows([entry('2026-11-20', 81.5), entry('2026-10-01', null, 'після відпустки')])).toEqual([
      ['2026-10-01', null, null, null, 80, null, null, null, 'після відпустки'],
      ['2026-11-20', 81.5, null, null, 80, null, null, null, null],
    ])
  })
})

describe('exportFileName', () => {
  it('builds a safe, dated file name', () => {
    expect(exportFileName('workouts', 'Анна Коваль', new Date(2026, 11, 1))).toBe('h8-workouts-анна-коваль-2026-12-01.csv')
    expect(exportFileName('body', '  ../Петро:*?  ', new Date(2026, 11, 1))).toBe('h8-body-петро-2026-12-01.csv')
    expect(exportFileName('body', '', new Date(2026, 11, 1))).toBe('h8-body-2026-12-01.csv')
    expect(exportFileName('workouts', 'Андрій Їжак', new Date(2026, 11, 1))).toBe('h8-workouts-андрій-їжак-2026-12-01.csv')
  })
})
