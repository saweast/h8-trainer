export type CsvValue = string | number | boolean | null | undefined

/**
 * Text that a spreadsheet would run as a formula ("=HYPERLINK(…)", "+1+1", "@SUM", "-2+3").
 * Names and titles are typed by users, so exported text gets a leading apostrophe instead.
 */
const FORMULA_START = /^[=+\-@\t\r]/

function cell(value: CsvValue, separator: string): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? '1' : '0'
  let text = value
  if (FORMULA_START.test(text)) text = `'${text}`
  const needsQuotes = text.includes(separator) || text.includes('"') || /[\r\n]/.test(text) || text !== text.trim()
  return needsQuotes ? `"${text.replaceAll('"', '""')}"` : text
}

/** RFC 4180 CSV: a header row, CRLF line breaks, quotes doubled. Numbers stay plain (dot decimals). */
export function toCsv(columns: string[], rows: CsvValue[][], separator = ','): string {
  return [columns, ...rows].map((row) => row.map((v) => cell(v, separator)).join(separator)).join('\r\n') + '\r\n'
}

/** Saves CSV text as a file. The UTF-8 BOM makes Excel read Cyrillic correctly. */
export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before the URL goes away.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
