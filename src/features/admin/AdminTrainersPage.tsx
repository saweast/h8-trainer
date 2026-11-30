import { Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Skeleton } from '@/components/ui/skeleton'
import { periodDelta, type AdminPeriod } from '@/lib/adminSeries'
import { cn } from '@/lib/utils'
import { useAdminTrainers, type AdminTrainerStats } from './api'
import { BackHeader } from './BackHeader'
import { BarRow } from './BarRow'

const PERIODS = [30, 90, 365] as const satisfies readonly AdminPeriod[]
type RankBy = 'sessions' | 'clientsActive' | 'packagesActive'
const RANKS: RankBy[] = ['sessions', 'clientsActive', 'packagesActive']

/** Trainers ranked by sessions, active clients or live packages, with the rest of their numbers. */
export function AdminTrainersPage() {
  const { t } = useTranslation()
  const [period, setPeriod] = useState<AdminPeriod>(30)
  const [rankBy, setRankBy] = useState<RankBy>('sessions')
  const { data, isPending, isError } = useAdminTrainers(period)

  const ranked = useMemo(
    () =>
      [...(data ?? [])].sort(
        (a, b) => b[rankBy] - a[rankBy] || b.sessions - a.sessions || a.displayName.localeCompare(b.displayName, 'uk'),
      ),
    [data, rankBy],
  )
  const max = ranked.length ? Math.max(...ranked.map((r) => r[rankBy])) : 0

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.trainers.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.trainers.subtitle')}</p>
        </div>
      </BackHeader>

      <SegmentedControl
        value={String(period)}
        onChange={(v) => setPeriod(Number(v) as AdminPeriod)}
        ariaLabel={t('admin.overview.period')}
        options={PERIODS.map((p) => ({ value: String(p), label: t(`admin.overview.period${p}`) }))}
      />

      <div className="-ml-4 flex gap-1.5 overflow-x-auto pl-4 [scrollbar-width:none]" role="group" aria-label={t('admin.trainers.rankBy')}>
        {RANKS.map((r) => (
          <Chip key={r} active={rankBy === r} onClick={() => setRankBy(r)}>
            {t(`admin.trainers.rank_${r}`)}
          </Chip>
        ))}
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={Trophy} title={t('admin.loadError')} />
      ) : ranked.length === 0 ? (
        <EmptyState icon={Trophy} title={t('admin.trainers.empty')} />
      ) : (
        <ol className="flex flex-col gap-2">
          {ranked.map((tr, i) => (
            <TrainerRow key={tr.trainerId} trainer={tr} rank={i + 1} rankBy={rankBy} max={max} />
          ))}
        </ol>
      )}
    </div>
  )
}

function TrainerRow({ trainer: tr, rank, rankBy, max }: { trainer: AdminTrainerStats; rank: number; rankBy: RankBy; max: number }) {
  const { t } = useTranslation()
  const delta = periodDelta(tr.sessions, tr.sessionsPrev)
  const deltaText =
    rankBy === 'sessions' && delta && delta.direction !== 'flat'
      ? `${delta.value > 0 ? '+' : '−'}${Math.abs(delta.value)}`
      : null

  return (
    <li>
      <Link
        to={`/admin/users/${tr.trainerId}`}
        className="flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-secondary/50"
      >
        <div className="flex items-center gap-3">
          <span className="tabular w-5 shrink-0 text-center text-sm font-medium text-muted-foreground">{rank}</span>
          <UserAvatar name={tr.displayName} src={tr.avatarUrl} />
          <p className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{tr.displayName || '—'}</span>
            {tr.isTrainer ? null : (
              <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                {t('admin.trainers.modeOff')}
              </span>
            )}
          </p>
        </div>
        <BarRow
          label={t(`admin.trainers.rank_${rankBy}`)}
          value={tr[rankBy]}
          max={max}
          valueText={String(tr[rankBy])}
          aside={
            deltaText ? (
              <span
                className={cn(
                  'tabular shrink-0 text-xs',
                  delta!.direction === 'up' ? 'text-[var(--lime-text)]' : 'text-[var(--danger-text)]',
                )}
                title={t('admin.overview.vsPrev')}
              >
                {deltaText}
              </span>
            ) : undefined
          }
        />
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <Fact label={t('admin.trainers.clients')} value={t('admin.trainers.clientsValue', { active: tr.clientsActive, total: tr.clients })} />
          <Fact label={t('admin.trainers.offline')} value={String(tr.clientsOffline)} />
          {rankBy === 'sessions' ? null : <Fact label={t('admin.trainers.sessions')} value={String(tr.sessions)} />}
          <Fact label={t('admin.trainers.groups')} value={String(tr.groupSessions)} />
          <Fact
            label={t('admin.trainers.packages')}
            value={
              tr.packagesExpiring
                ? t('admin.trainers.packagesValue', { active: tr.packagesActive, expiring: tr.packagesExpiring })
                : String(tr.packagesActive)
            }
          />
          <Fact label={t('admin.trainers.invites')} value={t('admin.trainers.invitesValue', { used: tr.invitesUsed, created: tr.invitesCreated })} />
        </dl>
      </Link>
    </li>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 justify-between gap-2">
      <dt className="truncate text-muted-foreground">{label}</dt>
      <dd className="tabular shrink-0 font-medium">{value}</dd>
    </div>
  )
}
