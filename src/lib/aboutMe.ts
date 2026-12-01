export type Sex = 'male' | 'female'

/** Optional facts the person shares about themselves (for achievements and leaderboards). */
export interface AboutMe {
  sex: Sex | null
  heightCm: number | null
  birthYear: number | null
}

export const HEIGHT_RANGE = { min: 100, max: 250 } as const
export const OLDEST_BIRTH_YEAR = 1920
/** Youngest allowed age; the database also rejects years after 2020. */
export const MIN_AGE = 13

export type AboutMeParse = { ok: true; value: AboutMe } | { ok: false; field: 'height' | 'year' }

/** Reads the profile form: blanks clear a field, anything out of range is rejected. */
export function parseAboutMe(input: { sex: Sex | null; height: string; year: string }, currentYear: number): AboutMeParse {
  const height = input.height.trim()
  const year = input.year.trim()

  let heightCm: number | null = null
  if (height) {
    const n = Number(height.replace(',', '.'))
    if (!Number.isFinite(n) || Math.round(n) < HEIGHT_RANGE.min || Math.round(n) > HEIGHT_RANGE.max) return { ok: false, field: 'height' }
    heightCm = Math.round(n)
  }

  let birthYear: number | null = null
  if (year) {
    const n = Number(year)
    const youngest = Math.min(currentYear - MIN_AGE, 2020)
    if (!Number.isInteger(n) || n < OLDEST_BIRTH_YEAR || n > youngest) return { ok: false, field: 'year' }
    birthYear = n
  }

  return { ok: true, value: { sex: input.sex, heightCm, birthYear } }
}
