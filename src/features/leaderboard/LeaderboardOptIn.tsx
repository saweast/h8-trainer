import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useLeaderboardOptIn, useSetLeaderboardOptIn } from './api'

/** "Show me in leaderboards": off by default; says what others will see. */
export function LeaderboardOptIn({ userId, className }: { userId: string | undefined; className?: string }) {
  const { t } = useTranslation()
  const { data: optedIn } = useLeaderboardOptIn(userId)
  const set = useSetLeaderboardOptIn(userId)
  if (optedIn === undefined) return null

  const toggle = (value: boolean) =>
    set.mutate(value, { onError: () => toast.error(t('profile.saveError')) })

  return (
    <label className={cn('flex items-start gap-3 rounded-2xl border bg-card p-4', className)}>
      <div className="flex-1">
        <p className="text-sm font-medium">{t('leaderboard.optIn')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('leaderboard.optInHint')}</p>
      </div>
      <Switch checked={optedIn} onCheckedChange={toggle} aria-label={t('leaderboard.optIn')} />
    </label>
  )
}
