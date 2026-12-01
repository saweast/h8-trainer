import { describe, expect, it } from 'vitest'
import { favoritesFirst } from './favorites'

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'uk')

describe('favoritesFirst', () => {
  const items = [{ name: 'Присідання' }, { name: 'Жим лежачи' }, { name: 'Тяга' }, { name: 'Віджимання' }]

  it('puts starred items first, each part sorted by name', () => {
    const starred = new Set(['Тяга', 'Віджимання'])
    expect(favoritesFirst(items, (e) => starred.has(e.name), byName).map((e) => e.name)).toEqual([
      'Віджимання',
      'Тяга',
      'Жим лежачи',
      'Присідання',
    ])
  })

  it('sorts by name alone when nothing is starred, without touching the input', () => {
    const input = [...items]
    expect(favoritesFirst(input, () => false, byName).map((e) => e.name)).toEqual(['Віджимання', 'Жим лежачи', 'Присідання', 'Тяга'])
    expect(input).toEqual(items)
  })
})
