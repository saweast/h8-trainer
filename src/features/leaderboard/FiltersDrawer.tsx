import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/common/Chip'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import type { Sex } from '@/lib/aboutMe'
import {
  AGE_GROUPS,
  HEIGHT_GROUPS,
  NO_FILTERS,
  groupLabel,
  weightClassLabel,
  weightClasses,
  type LeaderboardFilters,
} from '@/lib/leaderboard'

interface FiltersDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  filters: LeaderboardFilters
  onChange: (filters: LeaderboardFilters) => void
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  )
}

/** Sex, weight class, height and age: each narrows the board; "any" clears it. */
export function FiltersDrawer({ open, onOpenChange, filters, onChange }: FiltersDrawerProps) {
  const { t } = useTranslation()
  const set = (patch: Partial<LeaderboardFilters>) => onChange({ ...filters, ...patch })
  // classes depend on the sex filter, so changing it clears the class
  const setSex = (sex: Sex | null) => set({ sex, weightClass: null })

  const option = <K extends keyof LeaderboardFilters>(key: K, value: LeaderboardFilters[K], label: string) => (
    <Chip key={String(value)} active={filters[key] === value} onClick={() => set({ [key]: value } as Partial<LeaderboardFilters>)}>
      {label}
    </Chip>
  )

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
        <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <DrawerTitle className="font-heading text-lg">{t('leaderboard.filters')}</DrawerTitle>
          <DrawerDescription>{t('leaderboard.filtersHint')}</DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col gap-4 overflow-y-auto px-4">
          <Group title={t('aboutMe.sex')}>
            <Chip active={filters.sex === null} onClick={() => setSex(null)}>
              {t('leaderboard.any')}
            </Chip>
            <Chip active={filters.sex === 'female'} onClick={() => setSex('female')}>
              {t('leaderboard.women')}
            </Chip>
            <Chip active={filters.sex === 'male'} onClick={() => setSex('male')}>
              {t('leaderboard.men')}
            </Chip>
          </Group>
          <Group title={t('leaderboard.weightClass')}>
            {option('weightClass', null, t('leaderboard.any'))}
            {weightClasses(filters.sex).map((key) => option('weightClass', key, `${weightClassLabel(key)} ${t('workout.kg')}`))}
          </Group>
          <Group title={t('aboutMe.height')}>
            {option('height', null, t('leaderboard.any'))}
            {HEIGHT_GROUPS.map((key) => option('height', key, groupLabel(key)))}
          </Group>
          <Group title={t('leaderboard.age')}>
            {option('age', null, t('leaderboard.any'))}
            {AGE_GROUPS.map((key) => option('age', key, groupLabel(key)))}
          </Group>
        </div>
        <div className="flex gap-2 px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <Button variant="secondary" size="touch" onClick={() => onChange({ ...NO_FILTERS, scope: filters.scope })}>
            {t('leaderboard.reset')}
          </Button>
          <Button size="touch" className="flex-1" onClick={() => onOpenChange(false)}>
            {t('leaderboard.show')}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
