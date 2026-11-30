import { format } from 'date-fns'
import { useEffect } from 'react'
import { browserTimeZone } from '@/lib/dates'
import { supabase } from '@/lib/supabase'

const KEY = 'h8.activity'

function readMarked(): string | null {
  try {
    return window.localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function mark(value: string) {
  try {
    window.localStorage.setItem(KEY, value)
  } catch {
    // private mode: we'll just ping again next time
  }
}

/**
 * Tells the database once per local day that the signed-in user opened the app (feeds the
 * admin's "opened the app" counts; only the day is stored). Also re-checks when an installed app
 * comes back to the foreground on a new day.
 */
export function useActivityPing(userId: string | null) {
  useEffect(() => {
    if (!supabase || !userId) return
    const client = supabase
    const state = { inFlight: false }

    const ping = () => {
      const marker = `${userId}:${format(new Date(), 'yyyy-MM-dd')}`
      if (state.inFlight || readMarked() === marker) return
      state.inFlight = true
      void (async () => {
        try {
          const { error } = await client.rpc('touch_activity', { p_tz: browserTimeZone() })
          if (!error) mark(marker)
        } finally {
          state.inFlight = false
        }
      })()
    }

    ping()
    const onVisible = () => {
      if (document.visibilityState === 'visible') ping()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId])
}
