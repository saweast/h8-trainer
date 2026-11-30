import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('writes a header and rows with CRLF line breaks', () => {
    expect(toCsv(['Ім’я', 'Тренувань'], [['Анна', 3], ['Богдан', 0]])).toBe('Ім’я,Тренувань\r\nАнна,3\r\nБогдан,0\r\n')
  })

  it('quotes separators, quotes, line breaks and edge spaces', () => {
    expect(toCsv(['a'], [['Жим, лежачи'], ['"Ноги"'], ['два\nрядки'], [' пробіл ']])).toBe(
      'a\r\n"Жим, лежачи"\r\n"""Ноги"""\r\n"два\nрядки"\r\n" пробіл "\r\n',
    )
  })

  it('leaves empty cells for missing values and writes booleans as 1/0', () => {
    expect(toCsv(['a', 'b', 'c', 'd'], [[null, undefined, true, false]])).toBe('a,b,c,d\r\n,,1,0\r\n')
  })

  it('keeps numbers plain, including negatives and decimals', () => {
    expect(toCsv(['n'], [[-2.5], [1234.75], [Number.NaN]])).toBe('n\r\n-2.5\r\n1234.75\r\n\r\n')
  })

  it('defuses text a spreadsheet would run as a formula', () => {
    expect(toCsv(['a'], [['=HYPERLINK("x")'], ['+1'], ['-2+3'], ['@SUM(A1)']])).toBe(
      'a\r\n"\'=HYPERLINK(""x"")"\r\n\'+1\r\n\'-2+3\r\n\'@SUM(A1)\r\n',
    )
  })

  it('supports another separator', () => {
    expect(toCsv(['a', 'b'], [['x;y', 'z']], ';')).toBe('a;b\r\n"x;y";z\r\n')
  })
})
