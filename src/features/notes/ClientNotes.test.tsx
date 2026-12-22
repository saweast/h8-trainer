import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { ClientNote } from './api'
import { ClientNotes } from './ClientNotes'

const state = vi.hoisted(() => ({ notes: [] as unknown[] }))

vi.mock('./api', () => ({
  useClientNotes: () => ({ data: state.notes, isPending: false }),
  useSaveClientNote: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteClientNote: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/features/exercises/api', () => ({
  useExercises: () => ({ data: [] }),
  useExerciseMap: () => ({ map: new Map([['bench', { slug: null, name: 'Жим лежачи' }]]) }),
}))

const note = (id: string, patch: Partial<ClientNote> = {}): ClientNote => ({
  id,
  kind: 'note',
  exerciseId: null,
  muscle: null,
  body: id,
  updatedAt: '2026-12-01T10:00:00Z',
  ...patch,
})

const show = (notes: ClientNote[]) => {
  state.notes = notes
  render(<ClientNotes athleteId="a1" />)
}
const rows = () => within(screen.getByRole('list')).getAllByRole('button').map((b) => b.textContent)

describe('notes on the client page', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('uk')
  })
  afterEach(cleanup)

  it('shows two notes, restrictions first, and the rest on request', () => {
    show([
      note('Тренується зранку'),
      note('Хоче схуднути'),
      note('n3', { kind: 'prefer', muscle: 'back', body: '' }),
      note('n4', { kind: 'avoid', exerciseId: 'bench', body: 'болить плече' }),
    ])
    expect(rows()).toEqual(['Уникати: Жим лежачи · болить плече', 'Бажано: Спина'])

    fireEvent.click(screen.getByRole('button', { name: 'Показати всі (4)' }))
    expect(rows()).toHaveLength(4)

    fireEvent.click(screen.getByRole('button', { name: 'Згорнути' }))
    expect(rows()).toHaveLength(2)
  })

  it('has nothing to expand with two notes', () => {
    show([note('a'), note('b')])
    expect(rows()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Показати всі/ })).not.toBeInTheDocument()
  })

  it('is a single row that opens the form when there are no notes', () => {
    show([])
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Нотатки: Нова нотатка' }))
    expect(screen.getByRole('textbox', { name: 'Текст нотатки' })).toBeInTheDocument()
  })
})
