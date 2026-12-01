import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CountBadge } from '@/components/common/CountBadge'
import { useMode } from '@/features/mode/modeContext'
import { isVisible, levelOf, levelTotals, recentUnlocks, unseenUnlocks } from '@/lib/achievements'
import { AchievementIcon } from './AchievementBadge'
import { useAchievementText } from './useAchievementText'
import { useAchievements } from './api'

/**
 * Entry to the achievements page: the latest earned badges, level count and, on the person's own
 * card, how many are new. `forClient`: a trainer looking at a client (no "new" count, the
 * client's own trainer-only badges stay hidden).
 */
export function AchievementsCard({ athleteId, forClient = false }: { athleteId: string | undefined; forClient?: boolean }) {
  const { t } = useTranslation()
  const text = useAchievementText()
  const { canBeTrainer } = useMode()
  const { data } = useAchievements(athleteId)
  if (!data) return null

  const visible = data.filter((a) => isVisible(a, { isTrainer: !forClient && canBeTrainer }))
  const totals = levelTotals(visible)
  const recent = recentUnlocks(visible, 4)
  const fresh = forClient ? 0 : unseenUnlocks(visible).length
  const empty = forClient ? t('achievements.emptyClient') : t('achievements.emptyHint')

  return (
    <Link
      to={forClient ? `/achievements?athlete=${athleteId}` : '/achievements'}
      className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-secondary/50">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{t('achievements.title')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {totals.earned ? t('achievements.levelsCount', { earned: totals.earned, total: totals.total }) : empty}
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
