import { describe, expect, it } from 'vitest'
import { parseAboutMe } from './aboutMe'

describe('parseAboutMe', () => {
  it('reads height and birth year, blanks clear them', () => {
    expect(parseAboutMe({ sex: 'female', height: ' 168 ', year: '1995' }, 2026)).toEqual({
      ok: true,
      value: { sex: 'female', heightCm: 168, birthYear: 1995 },
    })
    expect(parseAboutMe({ sex: null, height: '', year: '' }, 2026)).toEqual({
      ok: true,
      value: { sex: null, heightCm: null, birthYear: null },
    })
    expect(parseAboutMe({ sex: 'male', height: '181,6', year: '' }, 2026)).toMatchObject({ ok: true, value: { heightCm: 182 } })
  })

  it('rejects heights and years out of range', () => {
    expect(parseAboutMe({ sex: null, height: '1.8', year: '' }, 2026)).toEqual({ ok: false, field: 'height' })
    expect(parseAboutMe({ sex: null, height: '300', year: '' }, 2026)).toEqual({ ok: false, field: 'height' })
    expect(parseAboutMe({ sex: null, height: '', year: '1900' }, 2026)).toEqual({ ok: false, field: 'year' })
    expect(parseAboutMe({ sex: null, height: '', year: '2015' }, 2026)).toEqual({ ok: false, field: 'year' })
    expect(parseAboutMe({ sex: null, height: '', year: '95' }, 2026)).toEqual({ ok: false, field: 'year' })
  })
})
