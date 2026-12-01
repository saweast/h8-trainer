import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CountBadge } from '@/components/common/CountBadge'
import { useMode } from '@/features/mode/modeContext'
import { isVisible, levelOf, levelTotals, recentUnlocks, unseenUnlocks } from '@/lib/achievements'
import { AchievementIcon } from './AchievementBadge'
import { useAchievementText } from './useAchievementText'
import { useAchievements } from './api'

/** Profile entry: the latest earned badges, level count and how many are new. */
export function AchievementsCard({ athleteId }: { athleteId: string | undefined }) {
  const { t } = useTranslation()
  const text = useAchievementText()
  const { canBeTrainer } = useMode()
  const { data } = useAchievements(athleteId)
  if (!data) return null

  const visible = data.filter((a) => isVisible(a, { isTrainer: canBeTrainer }))
  const totals = levelTotals(visible)
  const recent = recentUnlocks(visible, 4)
  const fresh = unseenUnlocks(visible).length

  return (
    <Link to="/achievements" className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-secondary/50">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{t('achievements.title')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {totals.earned ? t('achievements.levelsCount', { earned: totals.earned, total: totals.total }) : t('achievements.emptyHint')}
        </p>
      </div>
      {recent.length ? (
        <div className="flex -space-x-2">
          {recent.map(({ achievement: a, level }) => (
            <span key={a.id} title={text.name(a)}>
              <AchievementIcon id={a.id} level={levelOf(level.tier, a.tiers.length)} className="size-8 ring-card" />
            </span>
          ))}
        </div>
      ) : null}
      {fresh ? <CountBadge count={fresh} /> : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}
