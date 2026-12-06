import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { Workout, WorkoutExercise } from './api'
import { RestorePlanned } from './RestorePlanned'

const state = vi.hoisted(() => ({ planned: [] as string[], mutate: vi.fn(), queried: [] as boolean[] }))
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }))

vi.mock('./api', () => ({
  usePlannedExercises: (_id: string, enabled: boolean) => {
    state.queried.push(enabled)
    return { data: enabled ? state.planned : undefined }
  },
  useRestorePlanned: () => ({ mutate: state.mutate, isPending: false }),
}))
vi.mock('@/features/exercises/api', () => ({
  useExerciseMap: () => ({
    map: new Map([
      ['bench', { slug: null, name: 'Жим' }],
      ['squat', { slug: null, name: 'Присід' }],
      ['row', { slug: null, name: 'Тяга' }],
    ]),
  }),
}))
vi.mock('sonner', () => ({ toast }))

const exercise = (exerciseId: string, position: number): WorkoutExercise => ({
  id: `we-${exerciseId}`,
  exerciseId,
  position,
  notes: null,
  difficulty: null,
  athleteFeedback: null,
  superset: null,
  sets: [],
})

function workout(patch: Partial<Workout> = {}): Workout {
  return {
    id: 'w1',
    athleteId: 'a1',
    title: 'Ноги',
    startedAt: new Date(Date.now() - 90 * 60_000).toISOString(),
    finishedAt: null,
    notes: null,
    templateId: 't1',
    programId: null,
    membershipId: null,
    createdBy: 'me',
    groupId: null,
    lastActivityAt: new Date().toISOString(),
    pausedS: 600,
    resumedBy: 'me',
    exercises: [exercise('bench', 0)],
    ...patch,
  }
}

const show = (w: Workout, all: Workout[] = [w]) => render(<RestorePlanned workout={w} workouts={all} />)

describe('offering planned exercises back', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
  })
  afterEach(() => {
    cleanup()
    state.mutate.mockClear()
    state.queried = []
    toast.mockClear()
    toast.error.mockClear()
    toast.success.mockClear()
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it("doesn't ask (or even look) for a workout that wasn't continued", () => {
    state.planned = ['bench', 'squat']
    show(workout({ resumedBy: null }))
    expect(screen.queryByRole('button', { name: 'Повернути' })).not.toBeInTheDocument()
    expect(state.queried).not.toContain(true)
  })

  it("doesn't ask for a live workout cached by an older version (no resumedBy yet)", () => {
    state.planned = ['bench', 'squat']
    show(workout({ resumedBy: undefined as unknown as null }))
    expect(screen.queryByRole('button', { name: 'Повернути' })).not.toBeInTheDocument()
  })

  it('says so when the server had nothing to add', () => {
    state.planned = ['bench', 'squat']
    show(workout())
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }))
    state.mutate.mock.calls[0][1].onSuccess(0)
    expect(toast).toHaveBeenCalledWith('Нічого повертати: ці вправи вже є в тренуванні.')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('offers the missing exercises of the template and brings them back on a tap', () => {
    state.planned = ['bench', 'squat', 'row']
    show(workout())
    expect(screen.getByText('Повернути вправи з шаблону?')).toBeInTheDocument()
    expect(screen.getByText(/^Присід, Тяга — додадуться в кінець/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }))
    expect(state.mutate).toHaveBeenCalledWith({ workoutId: 'w1', workoutIds: ['w1'] }, expect.anything())
    state.mutate.mock.calls[0][1].onSuccess(2)
    expect(toast.success).toHaveBeenCalledWith('Вправи повернулися в кінець тренування')
  })

  it('says "plan" for a plan day, and is gone once nothing is missing', () => {
    state.planned = ['bench', 'squat']
    show(workout({ templateId: null }))
    expect(screen.getByText('Повернути вправи з плану?')).toBeInTheDocument()
    cleanup()
    show(workout({ exercises: [exercise('bench', 0), exercise('squat', 1)] }))
    expect(screen.queryByRole('button', { name: 'Повернути' })).not.toBeInTheDocument()
  })

  it('stays away once dismissed', () => {
    state.planned = ['bench', 'squat']
    show(workout())
    fireEvent.click(screen.getByRole('button', { name: 'Не треба' }))
    expect(screen.queryByRole('button', { name: 'Повернути' })).not.toBeInTheDocument()
    cleanup()
    show(workout())
    expect(screen.queryByRole('button', { name: 'Повернути' })).not.toBeInTheDocument()
  })

  it('needs the network', () => {
    state.planned = ['bench', 'squat']
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    show(workout())
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }))
    expect(state.mutate).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Повернути вправи можна лише з мережею.')
  })

  it('in a split session, brings back for every client part', () => {
    state.planned = ['bench', 'squat']
    const a = workout({ id: 'wa', groupId: 'g1' })
    const b = workout({ id: 'wb', groupId: 'g1', exercises: [exercise('bench', 0), exercise('squat', 1)] })
    show(a, [a, b])
    fireEvent.click(screen.getByRole('button', { name: 'Повернути' }))
    expect(state.mutate).toHaveBeenCalledWith({ workoutId: 'wa', workoutIds: ['wa', 'wb'] }, expect.anything())
  })
})
