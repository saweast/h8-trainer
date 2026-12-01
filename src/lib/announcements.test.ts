import { describe, expect, it } from 'vitest'
import { announcementStatus, fromLocalInput, isInternalLink, isValidAnnouncementLink, toLocalInput } from './announcements'

describe('isValidAnnouncementLink', () => {
  it('accepts https links, in-app paths and nothing', () => {
    expect(isValidAnnouncementLink('')).toBe(true)
    expect(isValidAnnouncementLink('https://h8-trainer.com/news')).toBe(true)
    expect(isValidAnnouncementLink('/profile')).toBe(true)
    expect(isValidAnnouncementLink('/')).toBe(true)
  })

  it('rejects other schemes, protocol-relative and plain http', () => {
    expect(isValidAnnouncementLink('//evil.example')).toBe(false)
    expect(isValidAnnouncementLink('javascript:alert(1)')).toBe(false)
    expect(isValidAnnouncementLink('http://example.com')).toBe(false)
    expect(isValidAnnouncementLink('profile')).toBe(false)
    expect(isValidAnnouncementLink('https://x.y/' + 'a'.repeat(300))).toBe(false)
  })
})

describe('isInternalLink', () => {
  it('tells app paths from external links', () => {
    expect(isInternalLink('/body')).toBe(true)
    expect(isInternalLink('https://x.y')).toBe(false)
    expect(isInternalLink('//x.y')).toBe(false)
  })
})

describe('announcementStatus', () => {
  const now = new Date(2026, 11, 10, 12).getTime()
  const iso = (h: number) => new Date(now + h * 3_600_000).toISOString()
  it('is scheduled, active or ended by its window', () => {
    expect(announcementStatus({ startsAt: iso(1), endsAt: null }, now)).toBe('scheduled')
    expect(announcementStatus({ startsAt: iso(-1), endsAt: null }, now)).toBe('active')
    expect(announcementStatus({ startsAt: iso(-1), endsAt: iso(1) }, now)).toBe('active')
    expect(announcementStatus({ startsAt: iso(-2), endsAt: iso(-1) }, now)).toBe('ended')
  })
})

describe('datetime-local conversion', () => {
  it('round-trips local time', () => {
    const iso = new Date(2026, 11, 1, 9, 30).toISOString()
    expect(toLocalInput(iso)).toBe('2026-12-01T09:30')
    expect(fromLocalInput('2026-12-01T09:30')).toBe(iso)
    expect(toLocalInput(null)).toBe('')
    expect(fromLocalInput('')).toBeNull()
  })
})
