import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { levelOf, unseenUnlocks } from '@/lib/achievements'
import { AchievementIcon } from './AchievementBadge'
import { useAchievementText } from './useAchievementText'
import { useAchievements, useMarkAchievementsSeen } from './api'

const SHOWN = 3

/**
 * Celebrates levels the person earned and hasn't seen yet (after finishing a workout). Only for
 * their own athlete: a trainer logging a client's session doesn't use up the client's moment.
 */
export function UnlockDrawer({ athleteId }: { athleteId: string | undefined }) {
  const { t } = useTranslation()
  const text = useAchievementText()
  const { data } = useAchievements(athleteId)
  const markSeen = useMarkAchievementsSeen(athleteId)
  const [closed, setClosed] = useState(false)
  const unlocks = data ? unseenUnlocks(data) : []
  const open = unlocks.length > 0 && !closed

  const close = () => {
    setClosed(true)
    markSeen.mutate()
  }

  return (
    <Drawer open={open} onOpenChange={(o) => !o && close()}>
      <DrawerContent className="mx-auto max-w-md">
        <DrawerHeader className="items-center text-center">
          <DrawerTitle className="font-heading text-lg">{t('achievements.unlocked', { count: unlocks.length })}</DrawerTitle>
          <DrawerDescription>{t('achievements.unlockedHint')}</DrawerDescription>
        </DrawerHeader>
        <ul className="flex flex-col gap-2 px-4">
          {unlocks.slice(0, SHOWN).map(({ achievement: a, level }, i) => (
            <li
              key={a.id}
              className="flex animate-in items-center gap-3 rounded-2xl border bg-card p-3 fade-in zoom-in-90 duration-500 [animation-fill-mode:both]"
              style={{ animationDelay: `${i * 150}ms` }}
            >
              <AchievementIcon id={a.id} level={levelOf(level.tier, a.tiers.length)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{text.name(a)}</p>
                <p className="text-xs text-muted-foreground">
                  {a.tiers.length > 1 ? `${text.levelName(a, level.tier)} · ` : ''}
                  {text.howTo(a, a.tiers[level.tier - 1])}
                </p>
              </div>
            </li>
          ))}
          {unlocks.length > SHOWN ? (
            <li className="text-center text-xs text-muted-foreground">{t('achievements.andMore', { count: unlocks.length - SHOWN })}</li>
          ) : null}
        </ul>
        <div className="flex flex-col gap-2 px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <Button size="xl" onClick={close}>
            {t('achievements.nice')}
          </Button>
          <Button asChild variant="secondary" size="touch" onClick={close}>
            <Link to="/achievements">{t('achievements.all')}</Link>
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
