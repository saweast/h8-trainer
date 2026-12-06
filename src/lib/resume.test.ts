import { describe, expect, it } from 'vitest'
import { canReopen, clockStart, missingPlanned, recorderOf, reopenErrorKind, REOPEN_WINDOW_MS } from './resume'

const finishedAt = '2026-12-06T10:00:00Z'
const at = (ms: number) => new Date(finishedAt).getTime() + ms

describe('continuing a finished workout', () => {
  const own = { finishedAt, groupId: null, createdBy: 'me' }

  it('is offered for 3 hours after the finish', () => {
    expect(canReopen(own, 'me', at(60_000))).toBe(true)
    expect(canReopen(own, 'me', at(REOPEN_WINDOW_MS))).toBe(true)
    expect(canReopen(own, 'me', at(REOPEN_WINDOW_MS + 1))).toBe(false)
  })

  it('is not offered for a workout in progress or without a user', () => {
    expect(canReopen({ ...own, finishedAt: null }, 'me', at(0))).toBe(false)
    expect(canReopen(own, undefined, at(0))).toBe(false)
  })

  it("lets the client continue the trainer's session, but a split session only its trainer", () => {
    expect(canReopen({ ...own, createdBy: 'trainer' }, 'client', at(0))).toBe(true)
    const split = { ...own, groupId: 'g', createdBy: 'trainer' }
    expect(canReopen(split, 'trainer', at(0))).toBe(true)
    expect(canReopen(split, 'client', at(0))).toBe(false)
  })

  it('hands the recording to whoever continued', () => {
    expect(recorderOf({ createdBy: 'trainer', resumedBy: null })).toBe('trainer')
    expect(recorderOf({ createdBy: 'trainer', resumedBy: 'client' })).toBe('client')
  })

  it('starts the clock later by the break', () => {
    expect(clockStart('2026-12-06T09:00:00.000Z', 0)).toBe('2026-12-06T09:00:00.000Z')
    expect(clockStart('2026-12-06T09:00:00.000Z', 25 * 60)).toBe('2026-12-06T09:25:00.000Z')
  })

  it('tells refusals apart', () => {
    expect(reopenErrorKind({ code: '55000' })).toBe('busy')
    expect(reopenErrorKind({ code: '22023' })).toBe('tooLate')
    expect(reopenErrorKind({ code: '42501' })).toBe('forbidden')
    expect(reopenErrorKind(new TypeError('Failed to fetch'))).toBe('other')
    expect(reopenErrorKind(null)).toBe('other')
  })
})

describe('missingPlanned', () => {
  it('lists what any of the workouts lacks, in the plan order, once', () => {
    const a = { exercises: [{ exerciseId: 'bench' }] }
    const b = { exercises: [{ exerciseId: 'bench' }, { exerciseId: 'squat' }] }
    expect(missingPlanned(['bench', 'squat', 'row', 'bench'], [a, b])).toEqual(['squat', 'row'])
    expect(missingPlanned(['bench'], [a, b])).toEqual([])
    expect(missingPlanned([], [a])).toEqual([])
  })
})
