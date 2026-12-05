import { format } from 'date-fns'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Download,
  Dumbbell,
  FileStack,
  GitMerge,
  History,
  Inbox,
  Megaphone,
  Radio,
  ShieldCheck,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { CountBadge } from '@/components/common/CountBadge'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/common/PageHeader'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useNow } from '@/features/workout/useNow'
import { currentLanguage, intlLocale } from '@/i18n'
import { ADMIN_PERIODS, bucketSizeFor, parseDay, periodDelta, type AdminPeriod } from '@/lib/adminSeries'
import { downloadCsv } from '@/lib/csv'
import { dateLocale } from '@/lib/dates'
import { cn } from '@/lib/utils'
import {
  fetchAdminWorkoutsExport,
  useAdminBadges,
  useAdminActivitySeries,
  useAdminLiveWorkouts,
  useAdminOverview,
  type AdminLiveWorkout,
} from './api'
import { workoutsCsv } from './csvExports'
import { ActiveUsersChart, UsersChart, WorkoutsChart } from './OverviewCharts'

/** A live workout with no change for this long is probably forgotten (it closes itself at 30). */
const IDLE_MINUTES = 10

function StatTile({
  label,
  value,
  delta,
  note,
}: {
  label: string
  value: string
  delta?: { text: string; direction: 'up' | 'down' | 'flat' } | null
  note?: string
}) {
  const Arrow = delta?.direction === 'down' ? ArrowDownRight : ArrowUpRight
  return (
    <div className="flex flex-col rounded-2xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-xl font-semibold">{value}</p>
      {delta ? (
        <p
          className={cn(
            'mt-0.5 flex items-center gap-0.5 text-xs',
            delta.direction === 'up' && 'text-[var(--lime-text)]',
            delta.direction === 'down' && 'text-[var(--danger-text)]',
            delta.direction === 'flat' && 'text-muted-foreground',
          )}
        >
          {delta.direction === 'flat' ? null : <Arrow className="size-3.5 shrink-0" aria-hidden />}
          <span className="tabular">{delta.text}</span>
        </p>
      ) : null}
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}

function LiveRow({ workout, now }: { workout: AdminLiveWorkout; now: number }) {
  const { t } = useTranslation()
  const minutes = Math.max(0, Math.round((now - new Date(workout.startedAt).getTime() - workout.pausedS * 1000) / 60_000))
  const idle = Math.max(0, Math.round((now - new Date(workout.lastActivityAt).getTime()) / 60_000))
  const who = workout.trainerName ? t('admin.overview.liveWithTrainer', { name: workout.trainerName }) : t('admin.overview.liveSelf')
  return (
    <li>
      <Link
        to={`/admin/workouts/${workout.id}`}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50"
      >
        <UserAvatar name={workout.athleteName} src={workout.athleteAvatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{workout.athleteName}</span>
            {workout.groupId ? (
              <span className="shrink-0 rounded-full bg-[var(--trainer-muted)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--trainer-text)]">
                {t('admin.overview.liveGroup')}
              </span>
            ) : null}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {who} · {t('admin.overview.liveMinutes', { count: minutes })} ·{' '}
            {t('admin.overview.liveSets', { count: workout.doneSets })}
          </p>
          {idle >= IDLE_MINUTES ? (
            <p className="text-xs text-[var(--warning-text)]">{t('admin.overview.liveIdle', { count: idle })}</p>
          ) : null}
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  )
}

/** The admin's start page: headline numbers, charts and who is training right now. */
export function AdminOverviewPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const [period, setPeriod] = useState<AdminPeriod>(30)
  const overview = useAdminOverview(period)
  const series = useAdminActivitySeries(period)
  const live = useAdminLiveWorkouts()
  const badges = useAdminBadges()
  const now = useNow(30_000)
  const num = new Intl.NumberFormat(intlLocale(lang))
  const day = (d: string) => format(parseDay(d), 'd MMM', { locale: dateLocale(lang) })

  const o = overview.data
  const vsPrev = t('admin.overview.vsPrev')
  const delta = (current: number, previous: number | null) => {
    const d = periodDelta(current, previous)
    if (!d) return null
    const sign = d.value > 0 ? '+' : d.value < 0 ? '−' : '±'
    return { text: `${sign}${num.format(Math.abs(d.value))} ${vsPrev}`, direction: d.direction }
  }
  // Compare app opens only once tracking covered the whole previous period.
  const openedComparable = o?.trackingSince != null && o.trackingSince <= shiftDay(o.from, -period)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('admin.overview.title')} />

      <SegmentedControl
        value={String(period)}
        onChange={(v) => setPeriod(Number(v) as AdminPeriod)}
        ariaLabel={t('admin.overview.period')}
        options={ADMIN_PERIODS.map((p) => ({ value: String(p), label: t(`admin.overview.period${p}`) }))}
      />

      {overview.isError ? (
        <EmptyState icon={Users} title={t('admin.loadError')} />
      ) : !o ? (
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <StatTile
            label={t('admin.overview.usersTotal')}
            value={num.format(o.usersTotal)}
            delta={{ text: t('admin.overview.newInPeriod', { count: o.usersNew }), direction: o.usersNew > 0 ? 'up' : 'flat' }}
          />
          <StatTile
            label={t('admin.overview.workoutsTile')}
            value={num.format(o.workouts)}
            delta={delta(o.workouts, o.workoutsPrev)}
            note={t('admin.overview.withTrainerCount', { count: o.workoutsWithTrainer })}
          />
          <StatTile label={t('admin.overview.trainedTile')} value={num.format(o.trained)} delta={delta(o.trained, o.trainedPrev)} />
          <StatTile
            label={t('admin.overview.openedTile')}
            value={o.trackingSince ? num.format(o.opened) : '—'}
            delta={openedComparable ? delta(o.opened, o.openedPrev) : null}
            note={
              !o.trackingSince
                ? t('admin.overview.openedNoData')
                : openedComparable
                  ? undefined
                  : t('admin.overview.openedSince', { date: day(o.trackingSince) })
            }
          />
          <StatTile
            label={t('admin.overview.trainersTile')}
            value={num.format(o.trainers)}
            note={t('admin.overview.clientsNote', { count: o.clients, offline: o.clientsOffline })}
          />
          <StatTile
            label={t('admin.overview.liveTile')}
            value={num.format(live.data?.length ?? o.live)}
            note={t('admin.overview.liveNote')}
          />
        </div>
      )}

      <section className="flex flex-col gap-2" aria-labelledby="admin-live">
        <h2 id="admin-live" className="flex items-center gap-1.5 text-[15px] font-medium">
          <Radio className="size-4 text-[var(--lime-text)]" aria-hidden />
          {t('admin.overview.liveTitle')}
        </h2>
        {live.isPending ? (
          <Skeleton className="h-16 rounded-2xl" />
        ) : live.isError ? (
          <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
        ) : live.data.length === 0 ? (
          <p className="rounded-2xl border bg-card px-4 py-5 text-center text-sm text-muted-foreground">
            {t('admin.overview.liveEmpty')}
          </p>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card">
            {live.data.map((w) => (
              <LiveRow key={w.id} workout={w} now={now} />
            ))}
          </ul>
        )}
      </section>

      {series.isError ? (
        <EmptyState icon={Users} title={t('admin.loadError')} />
      ) : !series.data ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : (
        <>
          <ActiveUsersChart
            key={period}
            days={series.data}
            trackingSince={o?.trackingSince ?? null}
            defaultSpan={period >= 90 ? 'w' : 'd'}
          />
          <WorkoutsChart days={series.data} bucket={bucketSizeFor(period)} />
          <UsersChart days={series.data} />
        </>
      )}

      <nav className="flex flex-col divide-y rounded-2xl border bg-card" aria-label={t('admin.overview.sections')}>
        <NavRow
          to="/admin/requests"
          icon={Inbox}
          title={t('admin.requests.title')}
          hint={t('admin.requests.hint')}
          badge={badges.data?.trainerRequests || undefined}
        />
        <NavRow to="/admin/users" icon={Users} title={t('admin.usersTitle')} hint={t('admin.usersHint')} />
        <NavRow to="/admin/announcements" icon={Megaphone} title={t('admin.announcements.title')} hint={t('admin.announcements.hint')} />
        <NavRow to="/admin/retention" icon={UserCheck} title={t('admin.retention.title')} hint={t('admin.retention.hint')} />
        <NavRow to="/admin/trainers" icon={Trophy} title={t('admin.trainers.title')} hint={t('admin.trainers.hint')} />
        <NavRow to="/admin/exercises" icon={Dumbbell} title={t('admin.exercises.title')} hint={t('admin.exercises.hint')} />
        <NavRow to="/admin/content" icon={FileStack} title={t('admin.content.title')} hint={t('admin.content.hint')} />
        <NavRow to="/admin/moderation" icon={GitMerge} title={t('admin.moderation.title')} hint={t('admin.moderation.hint')} />
        <NavRow to="/admin/quality" icon={ShieldCheck} title={t('admin.quality.title')} hint={t('admin.quality.hint')} />
        <NavRow to="/admin/log" icon={History} title={t('admin.log.title')} hint={t('admin.log.hint')} />
      </nav>

      <ExportCard period={period} />
    </div>
  )
}

function NavRow({ to, icon: Icon, title, hint, badge }: { to: string; icon: typeof Users; title: string; hint: string; badge?: number }) {
  return (
    <Link to={to} className="flex items-center gap-3 p-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-secondary/50">
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      {badge ? <CountBadge count={badge} /> : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}

/** Downloads the period's finished workouts as CSV (users are exported from the users page). */
function ExportCard({ period }: { period: AdminPeriod }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  const exportWorkouts = async () => {
    setBusy(true)
    try {
      const workouts = await fetchAdminWorkoutsExport(period)
      downloadCsv(`h8-workouts-${period}d-${format(new Date(), 'yyyy-MM-dd')}.csv`, workoutsCsv(workouts, t))
    } catch {
      toast.error(t('admin.loadError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4" aria-labelledby="admin-export">
      <div>
        <h2 id="admin-export" className="text-[15px] font-medium">
          {t('admin.export.title')}
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.export.hint')}</p>
      </div>
      <Button variant="secondary" size="touch" onClick={() => void exportWorkouts()} disabled={busy}>
        <Download aria-hidden />
        {t('admin.export.workouts', { period: t(`admin.overview.period${period}`).toLocaleLowerCase(currentLanguage()) })}
      </Button>
    </section>
  )
}

function shiftDay(day: string, by: number): string {
  const d = parseDay(day)
  d.setDate(d.getDate() + by)
  return format(d, 'yyyy-MM-dd')
}
