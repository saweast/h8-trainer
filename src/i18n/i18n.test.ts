import { afterEach, describe, expect, it, vi } from 'vitest'
import enGuides from '@/data/exercise-guides/en.json'
import ruGuides from '@/data/exercise-guides/ru.json'
import ukGuides from '@/data/exercise-guides/uk.json'
import i18n, { availableLanguages, currentLanguage, deviceHasRussian, intlLocale } from './index'
import en from './locales/en.json'
import ru from './locales/ru.json'
import uk from './locales/uk.json'

type Tree = { [key: string]: string | Tree }

/** "a.b.c" → value for every leaf string. */
function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') out.set(prefix + key, value)
    else for (const [k, v] of leaves(value, `${prefix}${key}.`)) out.set(k, v)
  }
  return out
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort()

describe('Russian locale', () => {
  const ukLeaves = leaves(uk as Tree)
  const ruLeaves = leaves(ru as Tree)

  it('has exactly the Ukrainian keys, with the same placeholders', () => {
    expect([...ruLeaves.keys()].filter((k) => !ukLeaves.has(k))).toEqual([])
    expect([...ukLeaves.keys()].filter((k) => !ruLeaves.has(k))).toEqual([])
    for (const [key, value] of ukLeaves) expect(placeholders(ruLeaves.get(key)!), key).toEqual(placeholders(value))
  })

  it('is written in Russian, not Ukrainian', () => {
    const ukrainian = [...ruLeaves].filter(([, v]) => /[іїєґ]/i.test(v)).map(([k]) => k)
    expect(ukrainian).toEqual([])
    for (const [key, value] of ruLeaves) expect(value.trim(), key).not.toBe('')
  })

  it('has a guide for every exercise that has one in Ukrainian and English', () => {
    expect(Object.keys(ruGuides).sort()).toEqual(Object.keys(ukGuides).sort())
    expect(Object.keys(ruGuides).sort()).toEqual(Object.keys(enGuides).sort())
    expect(JSON.stringify(ruGuides)).not.toMatch(/[іїєґ]/i)
  })
})

describe('English locale', () => {
  const PLURAL = /_(one|few|many|other)$/
  const ukLeaves = leaves(uk as Tree)
  const enLeaves = leaves(en as Tree)
  /** Plural forms differ (English has no _few/_many), so compare keys without the suffix. */
  const bases = (keys: Iterable<string>) => [...new Set([...keys].map((k) => k.replace(PLURAL, '')))].sort()

  it('has the Ukrainian keys, with English plural forms', () => {
    expect(bases(enLeaves.keys())).toEqual(bases(ukLeaves.keys()))
    expect([...enLeaves.keys()].filter((k) => /_(few|many)$/.test(k))).toEqual([])
    for (const key of ukLeaves.keys()) {
      if (key.endsWith('_one')) expect(enLeaves.has(key) && enLeaves.has(key.replace(/_one$/, '_other')), key).toBe(true)
    }
  })

  it('keeps the placeholders of every key', () => {
    for (const [key, value] of ukLeaves) {
      const english = enLeaves.get(key.replace(/_(few|many)$/, '_other'))
      if (english !== undefined) expect(placeholders(english), key).toEqual(placeholders(value))
    }
    for (const [key, value] of enLeaves) expect(value.trim(), key).not.toBe('')
  })
})

describe('language choice', () => {
  const setDeviceLanguages = (langs: string[]) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(langs)
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(langs[0] ?? '')
  }

  afterEach(async () => {
    vi.restoreAllMocks()
    await i18n.changeLanguage('uk')
  })

  it('offers Russian only when the device has it among its languages', () => {
    setDeviceLanguages(['en-US', 'uk'])
    expect(deviceHasRussian()).toBe(false)
    expect(availableLanguages()).toEqual(['uk', 'en'])

    setDeviceLanguages(['uk-UA', 'ru-UA'])
    expect(deviceHasRussian()).toBe(true)
    expect(availableLanguages()).toEqual(['uk', 'en', 'ru'])
  })

  it('keeps Russian on offer once it is picked, even if the device changes', async () => {
    setDeviceLanguages(['en-US'])
    await i18n.changeLanguage('ru')
    expect(currentLanguage()).toBe('ru')
    expect(availableLanguages()).toContain('ru')
  })

  it('never switches to Russian on its own', () => {
    setDeviceLanguages(['ru-RU'])
    expect(currentLanguage()).toBe('uk')
  })

  it('maps languages to Intl locales', () => {
    expect(intlLocale('ru')).toBe('ru-RU')
    expect(new Intl.NumberFormat(intlLocale('ru')).format(62.5)).toBe('62,5')
  })
})
