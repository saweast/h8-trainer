import { format, parseISO } from 'date-fns'
import { Check, Flame, Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useEndPause, useStreakStatus } from './api'
import { PauseDrawer } from './PauseDrawer'

/** The weekly streak now: current and best, this week's state, and the pause. */
export function StreakCard({ athleteId }: { athleteId: string | undefined }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data } = useStreakStatus(athleteId)
  const end = useEndPause(athleteId)
  const [pausing, setPausing] = useState(false)
  if (!data) return null

  const date = (iso: string) => format(parseISO(iso), 'd MMMM', { locale: dateLocale(lang) })
  const { pause } = data
  const status = data.pausedNow
    ? t('streak.pausedUntil', { date: date(pause!.endsOn) })
    : pause
      ? t('streak.pausePlanned', { from: date(pause.startsOn), to: date(pause.endsOn) })
      : data.thisWeek
        ? t('streak.thisWeekDone')
        : data.current > 0
          ? t('streak.thisWeekPending')
          : t('streak.startHint')

  const stop = () =>
    end.mutate(pause!.id, {
      onSuccess: () => toast.success(t('streak.ended')),
      onError: () => toast.error(t('streak.saveError')),
    })

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-full',
            data.pausedNow
              ? 'bg-secondary text-muted-foreground'
              : data.current > 0
                ? 'bg-level-bronze-muted text-level-bronze'
                : 'bg-secondary text-muted-foreground/60',
          )}
          aria-hidden
        >
          {data.pausedNow ? <Pause className="size-5" /> : <Flame className="size-6" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{t('streak.current')}</p>
          <p className="font-heading text-lg leading-tight">{t('streak.weeks', { count: data.current })}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">{t('streak.best')}</p>
          <p className="tabular text-sm font-medium">{t('streak.weeks', { count: data.best })}</p>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {data.thisWeek && !data.pausedNow ? <Check className="size-3.5 shrink-0 text-lime-text dark:text-lime" aria-hidden /> : null}
        {status}
      </p>

      {pause ? (
        <Button variant="secondary" size="touch" disabled={end.isPending} onClick={stop}>
          <Play aria-hidden />
          {data.pausedNow ? t('streak.endPause') : t('streak.cancelPause')}
        </Button>
      ) : (
        <Button variant="secondary" size="touch" onClick={() => setPausing(true)}>
          <Pause aria-hidden />
          {t('streak.pause')}
        </Button>
      )}

      <PauseDrawer athleteId={athleteId} today={data.today} open={pausing} onOpenChange={setPausing} />
    </section>
  )
}
