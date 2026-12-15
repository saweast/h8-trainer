import { ArrowLeft, ChevronDown, ChevronRight, Medal, Scale, SlidersHorizontal, Users, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { exerciseName } from '@/data/exercises'
import { useMyAthleteId } from '@/features/athlete/useMyAthlete'
import { useAuth } from '@/features/auth/authContext'
import { useBodyMeasurements } from '@/features/body/api'
import { useExerciseMap } from '@/features/exercises/api'
import { ExercisePicker } from '@/features/exercises/ExercisePicker'
import { currentLanguage } from '@/i18n'
import { formatKg, formatVolume } from '@/lib/format'
import {
  BOARDS,
  NO_FILTERS,
  PERIODS,
  STRENGTH_METRICS,
  activeFilterCount,
  defaultPeriod,
  metricFor,
  needsBodyWeight,
  type Board,
  type LeaderboardFilters,
  type LeaderboardMetric,
  type Period,
  type StrengthMetric,
} from '@/lib/leaderboard'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { LEADERBOARD_LIMIT, useLeaderboard, useLeaderboardOptIn, type LeaderboardRow } from './api'
import { FiltersDrawer } from './FiltersDrawer'
import { LeaderboardOptIn } from './LeaderboardOptIn'

const DEFAULT_EXERCISE = 'barbell_bench_press'

const PLACE_CLASSES: Record<number, string> = {
  1: 'bg-level-gold-muted text-level-gold',
  2: 'bg-level-silver-muted text-level-silver',
  3: 'bg-level-bronze-muted text-level-bronze',
}

export function LeaderboardPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const { data: exercises, map } = useExerciseMap()
  const { data: optedIn } = useLeaderboardOptIn(user?.id)

  // ?exercise=<id> opens the strength board for that exercise (from the exercise page)
  const linked = params.get('exercise')
  const [board, setBoard] = useState<Board>('strength')
  const [strength, setStrength] = useState<StrengthMetric>('e1rm')
  const [period, setPeriod] = useState<Period>(defaultPeriod('strength'))
  const [picked, setPicked] = useState<string | null>(linked)
  const [volumeExercise, setVolumeExercise] = useState<string | null>(null)
  const [filters, setFilters] = useState<LeaderboardFilters>(NO_FILTERS)
  const [picking, setPicking] = useState(false)
  const [filtering, setFiltering] = useState(false)

  const benchId = exercises?.find((e) => e.slug === DEFAULT_EXERCISE)?.id ?? null
  const strengthExercise = picked ?? benchId
  const exerciseId = board === 'strength' ? strengthExercise : board === 'volume' ? volumeExercise : null
  const metric = metricFor(board, strength)
  const exercise = exerciseId ? map.get(exerciseId) : undefined

  // Boards that place people by body weight leave out anyone without a weigh-in: say so.
  const { data: myAthleteId } = useMyAthleteId()
  const weighs = needsBodyWeight(metric, filters)
  const { data: body } = useBodyMeasurements(weighs ? myAthleteId : undefined)
  const noWeight = weighs && body !== undefined && !body.some((e) => e.weightKg !== null)

  const { data, isPending, isError } = useLeaderboard(
    { metric, exerciseId, period, filters },
    board !== 'strength' || exerciseId !== null,
  )

  const switchBoard = (next: Board) => {
    setBoard(next)
    setPeriod(defaultPeriod(next))
  }

  const pickExercise = (id: string) => {
    if (board === 'strength') setPicked(id)
    else setVolumeExercise(id)
    setPicking(false)
  }

  const filterCount = activeFilterCount(filters)

  return (
    <div className="flex flex-col gap-4">
      <div className="-mt-1 flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-touch"
          className="-ml-2"
          aria-label={t('common.back')}
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/progress'))}
        >
          <ArrowLeft />
        </Button>
        <h1 className="font-heading min-w-0 flex-1 text-[22px] leading-tight">{t('leaderboard.title')}</h1>
      </div>

      <SegmentedControl<Board>
        ariaLabel={t('leaderboard.board')}
        value={board}
        onChange={switchBoard}
        options={BOARDS.map((b) => ({ value: b, label: t(`leaderboard.boards.${b}`) }))}
      />

      {board !== 'workouts' ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border bg-card px-3.5 text-left text-sm font-medium"
          >
            <span className="truncate">
              {exercise ? exerciseName(exercise, lang) : board === 'volume' ? t('leaderboard.allExercises') : '…'}
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
          {board === 'volume' && volumeExercise ? (
            <Button variant="ghost" size="icon-touch" aria-label={t('leaderboard.allExercises')} onClick={() => setVolumeExercise(null)}>
              <X />
            </Button>
          ) : null}
        </div>
      ) : null}

      {board === 'strength' ? (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {STRENGTH_METRICS.map((m) => (
            <Chip key={m} active={strength === m} onClick={() => setStrength(m)}>
              {t(`leaderboard.metrics.${m}`)}
            </Chip>
          ))}
        </div>
      ) : null}

      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {PERIODS.map((p) => (
          <Chip key={p} active={period === p} onClick={() => setPeriod(p)}>
            {t(`leaderboard.periods.${p}`)}
          </Chip>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Chip
          active={filters.scope === 'trainer'}
          onClick={() => setFilters({ ...filters, scope: filters.scope === 'trainer' ? 'all' : 'trainer' })}
        >
          <Users className="size-4" aria-hidden />
          {t('leaderboard.myGroup')}
        </Chip>
        <Chip active={filterCount > 0} onClick={() => setFiltering(true)}>
          <SlidersHorizontal className="size-4" aria-hidden />
          {t('leaderboard.filters')}
          {filterCount ? <span className="tabular">· {filterCount}</span> : null}
        </Chip>
      </div>

      {optedIn === false ? <LeaderboardOptIn userId={user?.id} /> : null}

      {noWeight ? (
        <Link
          to="/body"
          className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning-muted p-4 transition-colors hover:bg-warning-muted/70"
        >
          <Scale className="size-5 shrink-0 text-warning-text" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{t('leaderboard.needWeight')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('leaderboard.needWeightHint')}</p>
          </div>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}

      {data?.rows.length ? (
        <section className="flex flex-col gap-2">
          <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
            {data.rows.map((row, i) => (
              <li key={`${row.place}-${i}`}>
                {/* the caller's own row below the top */}
                {i >= LEADERBOARD_LIMIT ? (
                  <div className="py-1 text-center text-xs text-muted-foreground" aria-hidden>
                    ···
                  </div>
                ) : null}
                <Row row={row} metric={metric} />
              </li>
            ))}
          </ol>
          <p className="text-center text-xs text-muted-foreground">{t('leaderboard.total', { count: data.total })}</p>
        </section>
      ) : !isSupabaseConfigured ? (
        <EmptyState icon={Medal} title={t('leaderboard.title')} body={t('common.needsDatabase')} />
      ) : isPending ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14 rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <EmptyState icon={Medal} title={t('leaderboard.error')} />
      ) : (
        <EmptyState icon={Medal} title={t('leaderboard.empty')} body={t('leaderboard.emptyHint')} />
      )}

      <ExercisePicker open={picking} onOpenChange={setPicking} onPick={(e) => pickExercise(e.id)} catalogOnly />
      <FiltersDrawer open={filtering} onOpenChange={setFiltering} filters={filters} onChange={setFilters} />
    </div>
  )
}

function Row({ row, metric }: { row: LeaderboardRow; metric: LeaderboardMetric }) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex min-h-14 items-center gap-3 px-3 py-2', row.isMe && 'bg-primary/10')}>
      <span
        className={cn(
          'tabular flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          PLACE_CLASSES[row.place] ?? 'text-muted-foreground',
        )}
      >
        {row.place}
      </span>
      <UserAvatar name={row.name} src={row.avatarUrl} className="size-8" />
      <p className="min-w-0 flex-1 truncate text-sm font-medium">
        {row.name}
        {row.isMe ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{t('leaderboard.you')}</span> : null}
      </p>
      <span className="tabular shrink-0 text-sm font-medium">
        <Value metric={metric} value={row.value} />
      </span>
    </div>
  )
}

function Value({ metric, value }: { metric: LeaderboardMetric; value: number }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  switch (metric) {
    case 'e1rm':
    case 'weight':
      return `${formatKg(value, lang)} ${t('workout.kg')}`
    case 'volume':
      return `${formatVolume(value, lang)} ${t('workout.kg')}`
    case 'relative':
      return `×${new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`
    case 'reps':
      return t('leaderboard.reps', { count: value })
    case 'workouts':
      return t('leaderboard.workouts', { count: value })
  }
}
