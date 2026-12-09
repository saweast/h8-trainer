import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test as base, expect } from '@playwright/test'

type Lang = 'uk' | 'en' | 'ru'

const locales = new Map<Lang, unknown>()

/**
 * A UI string from src/i18n/locales, so a copy edit doesn't break the suite. Plain keys only (no plurals
 * or interpolation).
 */
export function t(key: string, lang: Lang = 'uk'): string {
  if (!locales.has(lang)) {
    const file = path.resolve(import.meta.dirname, `../src/i18n/locales/${lang}.json`)
    locales.set(lang, JSON.parse(readFileSync(file, 'utf8')))
  }
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], locales.get(lang))
  if (typeof value !== 'string') throw new Error(`No string for ${lang}:${key}`)
  return value
}

export const test = base.extend<{ demo: boolean }>({
  // Signed in to the demo, as after "Open demo" on the login screen. `test.use({ demo: false })` starts signed out.
  demo: [true, { option: true }],
  page: async ({ page, demo }, provide) => {
    if (demo) await page.addInitScript(() => window.sessionStorage.setItem('h8.demo', '1'))
    // A smoke test fails on any uncaught error, even when the screen still looks right.
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await provide(page)
    expect(errors, 'uncaught errors in the page').toEqual([])
  },
})

export { expect }
