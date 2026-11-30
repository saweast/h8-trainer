import { useTranslation } from 'react-i18next'
import { currentLanguage } from '@/i18n'
import { lastActiveMs, type UserActivityFields } from '@/lib/adminUsers'
import { relativeDay } from '@/lib/dates'

/** "активність: вчора" / "ще не був активним" for a user row or header. */
export function useLastActiveLabel() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (u: UserActivityFields, now: number) => {
    const last = lastActiveMs(u)
    if (last === null) return t('admin.users.neverActive')
    // The end-of-day timestamp of an app open would read as "tomorrow" in the evening; cap at now.
    const when = relativeDay(new Date(Math.min(last, now)), new Date(now), lang, {
      today: t('common.today'),
      yesterday: t('common.yesterday'),
    })
    return t('admin.users.lastActive', { when })
  }
}
