import { ArrowLeft, Check, Trophy } from 'lucide-react'
import { format } from 'date-fns'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { useMyAthleteId } from '@/features/athlete/useMyAthlete'
import { useMode } from '@/features/mode/modeContext'
import { useAthlete } from '@/features/trainer/api'
import { currentLanguage } from '@/i18n'
import {
  ACHIEVEMENT_CATEGORIES,
  currentTier,
  isVisible,
  levelOf,
  levelTotals,
  isInSeason,
  nextGoal,
  shownLevel,
  type Achievement,
} from '@/lib/achievements'
import { dateLocale } from '@/lib/dates'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { AchievementIcon } from './AchievementBadge'
import { StreakCard } from './StreakCard'
import { useAchievementText } from './useAchievementText'
import { useAchievements, useMarkAchievementsSeen } from './api'

export function AchievementsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { canBeTrainer } = useMode()
  const { data: myAthleteId } = useMyAthleteId()
  // A trainer opens a client's achievements with ?athlete=<id>; the RPC checks access.
  const [params] = useSearchParams()
  const athleteId = params.get('athlete') ?? myAthleteId
  const isMine = athleteId !== undefined && athleteId === myAthleteId
  const { data: other } = useAthlete(params.get('athlete') ?? undefined)
  const { data } = useAchievements(athleteId)
  const markSeen = useMarkAchievementsSeen(athleteId)
  const [open, setOpen] = useState<Achievement | null>(null)
  const [today] = useState(() => new Date())

  // a client's page shows their trainer-only badges only once earned
  const isTrainer = isMine && canBeTrainer
  const visible = useMemo(() => (data ?? []).filter((a) => isVisible(a, { isTrainer })), [data, isTrainer])
  const totals = levelTotals(visible)
  const hasUnseen = isMine && visible.some((a) => a.earned.some((e) => !e.seen))

  // Opening the page counts as seeing the new levels.
  const { mutate: mark } = markSeen
  useEffect(() => {
    if (hasUnseen) mark()
  }, [hasUnseen, mark])

  return (
    <div className="flex flex-col gap-4">
      <div className="-mt-1 flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-touch"
          className="-ml-2"
          aria-label={t('common.back')}
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))}
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          {other ? <p className="truncate text-xs text-muted-foreground">{other.displayName}</p> : null}
          <h1 className="font-heading text-[22px] leading-tight">{t('achievements.title')}</h1>
        </div>
        {data ? (
          <p className="tabular shrink-0 text-xs text-muted-foreground">
            {t('achievements.levelsCount', { earned: totals.earned, total: totals.total })}
          </p>
        ) : null}
      </div>

      <StreakCard athleteId={athleteId} />

      {data ? (
        ACHIEVEMENT_CATEGORIES.map((category) => {
          const items = visible.filter((a) => a.category === category)
          if (!items.length) return null
          return (
            <section key={category} className="flex flex-col gap-2">
              <h2 className="text-xs font-medium text-muted-foreground">{t(`achievements.categories.${category}`)}</h2>
              <div className="grid grid-cols-3 gap-2">
                {items.map((a) => (
                  <AchievementTile key={a.id} achievement={a} inSeason={isInSeason(a.id, today)} onOpen={() => setOpen(a)} />
                ))}
              </div>
            </section>
          )
        })
      ) : !isSupabaseConfigured ? (
        <EmptyState icon={Trophy} title={t('achievements.title')} body={t('common.needsDatabase')} />
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      )}

      <AchievementDrawer achievement={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function AchievementTile({ achievement: a, inSeason, onOpen }: { achievement: Achievement; inSeason: boolean; onOpen: () => void }) {
  const { t } = useTranslation()
  const text = useAchievementText()
  const goal = nextGoal(a)
  const level = shownLevel(a)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative flex flex-col items-center gap-1.5 rounded-2xl border bg-card px-2 pt-3 pb-2.5 text-center transition-colors hover:bg-secondary/50"
    >
      {/* a seasonal badge that can be earned today */}
      {inSeason ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
          {t('achievements.now')}
        </span>
      ) : null}
      <AchievementIcon id={a.id} level={level} />
      <span className={cn('line-clamp-2 text-xs leading-tight font-medium', !level && 'text-muted-foreground')}>{text.name(a)}</span>
      {goal ? (
        <Progress value={goal.progress * 100} className="mt-auto h-1 w-4/5" aria-label={text.name(a)} />
      ) : (
        <span className="mt-auto h-1" aria-hidden />
      )}
    </button>
  )
}

function AchievementDrawer({ achievement, onClose }: { achievement: Achievement | null; onClose: () => void }) {
  return (
    <Drawer open={achievement !== null} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">{achievement ? <Details a={achievement} /> : null}</DrawerContent>
    </Drawer>
  )
}

function Details({ a }: { a: Achievement }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const text = useAchievementText()
  const goal = nextGoal(a)
  const reached = currentTier(a)
  const earnedAt = (tier: number) => a.earned.find((e) => e.tier === tier)?.earnedAt

  return (
    <>
      <DrawerHeader className="items-center text-center">
        <AchievementIcon id={a.id} level={shownLevel(a)} className="size-20" />
        <DrawerTitle className="font-heading mt-2 text-lg">{text.name(a)}</DrawerTitle>
        <DrawerDescription>{text.howTo(a)}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {goal && a.value !== null ? (
          <div className="flex flex-col gap-1.5">
            <Progress value={goal.progress * 100} className="h-2" aria-label={text.name(a)} />
            <p className="tabular text-right text-xs text-muted-foreground">
              {text.amount(a, a.value)} / {text.amount(a, goal.target)}
            </p>
          </div>
        ) : null}
        {a.tiers.length > 1 ? (
          <ol className="flex flex-col divide-y rounded-2xl border bg-card">
            {a.tiers.map((threshold, i) => {
              const tier = i + 1
              const date = earnedAt(tier)
              return (
                <li key={tier} className="flex items-center gap-3 px-3 py-2.5">
                  <AchievementIcon
                    id={a.id}
                    level={tier <= reached ? levelOf(tier, a.tiers.length) : null}
                    className="size-8 ring-1"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{text.levelName(a, tier)}</p>
                    <p className="text-xs text-muted-foreground">{text.howTo(a, threshold)}</p>
                  </div>
                  {date ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <Check className="size-3.5" aria-hidden />
                      {format(new Date(date), 'd MMM yyyy', { locale: dateLocale(lang) })}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ol>
        ) : earnedAt(1) ? (
          <p className="text-center text-xs text-muted-foreground">
            {t('achievements.earnedOn', { date: format(new Date(earnedAt(1)!), 'd MMMM yyyy', { locale: dateLocale(lang) }) })}
          </p>
        ) : null}
      </div>
    </>
  )
}
