import { Dumbbell } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/common/EmptyState'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { Skeleton } from '@/components/ui/skeleton'
import { exerciseName } from '@/data/exercises'
import { currentLanguage } from '@/i18n'
import { setsByMuscle } from '@/lib/adminAnalytics'
import type { AdminPeriod } from '@/lib/adminSeries'
import { useAdminExerciseStats, type AdminExerciseStat } from './api'
import { BackHeader } from './BackHeader'
import { BarRow } from './BarRow'

const PERIODS = [30, 90, 365] as const satisfies readonly AdminPeriod[]
const TOP = 15

/** Which exercises and muscle groups people actually train, and catalog entries nobody uses. */
export function AdminExercisesPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const [period, setPeriod] = useState<AdminPeriod>(30)
  const { data, isPending, isError } = useAdminExerciseStats(period)

  const used = useMemo(() => (data ?? []).filter((e) => e.workouts > 0), [data])
  const unused = useMemo(
    () =>
      (data ?? [])
        .filter((e) => e.workouts === 0 && !e.isCustom)
        .sort((a, b) => a.workoutsAllTime - b.workoutsAllTime || exerciseName(a, lang).localeCompare(exerciseName(b, lang), lang)),
    [data, lang],
  )
  const muscles = useMemo(() => setsByMuscle(used), [used])
  const totalSets = muscles.reduce((sum, m) => sum + m.sets, 0)
  const pct = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'uk-UA', { style: 'percent', maximumFractionDigits: 0 })

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.exercises.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.exercises.subtitle')}</p>
        </div>
      </BackHeader>

      <SegmentedControl
        value={String(period)}
        onChange={(v) => setPeriod(Number(v) as AdminPeriod)}
        ariaLabel={t('admin.overview.period')}
        options={PERIODS.map((p) => ({ value: String(p), label: t(`admin.overview.period${p}`) }))}
      />

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={Dumbbell} title={t('admin.loadError')} />
      ) : (
        <>
          <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
            <div>
              <h2 className="text-[15px] font-medium">{t('admin.exercises.muscles')}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.exercises.musclesHint')}</p>
            </div>
            {muscles.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{t('admin.exercises.noData')}</p>
            ) : (
              muscles.map((m) => (
                <BarRow
                  key={m.muscleGroup}
                  label={t(`muscle.${m.muscleGroup}`)}
                  value={m.sets}
                  max={muscles[0].sets}
                  valueText={`${m.sets} · ${pct.format(m.sets / totalSets)}`}
                />
              ))
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
            <div>
              <h2 className="text-[15px] font-medium">{t('admin.exercises.top')}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.exercises.topHint', { count: TOP })}</p>
            </div>
            {used.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{t('admin.exercises.noData')}</p>
            ) : (
              used.slice(0, TOP).map((e) => <TopRow key={e.exerciseId} exercise={e} max={used[0].workouts} />)
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
            <h2 className="text-[15px] font-medium">{t('admin.exercises.unused', { count: unused.length })}</h2>
            <p className="text-xs text-muted-foreground">{t('admin.exercises.unusedHint')}</p>
            {unused.length ? (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                  {t('admin.exercises.showList')}
                </summary>
                <ul className="mt-2 divide-y">
                  {unused.map((e) => (
                    <li key={e.exerciseId} className="flex items-baseline justify-between gap-3 py-2">
                      <span className="min-w-0 truncate">{exerciseName(e, lang)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {e.workoutsAllTime ? t('admin.exercises.allTime', { count: e.workoutsAllTime }) : t('admin.exercises.never')}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </>
      )}
    </div>
  )
}

function TopRow({ exercise: e, max }: { exercise: AdminExerciseStat; max: number }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <BarRow
      label={
        <span className="flex items-center gap-1.5">
          <span className="truncate">{exerciseName(e, lang)}</span>
          {e.isCustom ? (
            <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {t('admin.exercises.custom')}
            </span>
          ) : null}
        </span>
      }
      value={e.workouts}
      max={max}
      valueText={String(e.workouts)}
      sub={`${t(`muscle.${e.muscleGroup}`)} · ${t('admin.exercises.people', { count: e.athletes })} · ${t('admin.exercises.sets', { count: e.sets })}`}
    />
  )
}
