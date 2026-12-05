import { format } from 'date-fns'
import { ChevronRight, UserCheck } from 'lucide-react'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { EmptyState } from '@/components/common/EmptyState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Skeleton } from '@/components/ui/skeleton'
import { currentLanguage, intlLocale, type Language } from '@/i18n'
import { averageRetention, churnedUsers, cohortRows, workoutFunnel, type CohortRow } from '@/lib/adminAnalytics'
import { parseDay } from '@/lib/adminSeries'
import { dateLocale } from '@/lib/dates'
import { useAdminRetention, useAdminUsers } from './api'
import { BackHeader } from './BackHeader'
import { BarRow } from './BarRow'
import { useLastActiveLabel } from './lastActive'

const WEEKS = 12

function percent(share: number, lang: Language) {
  return new Intl.NumberFormat(intlLocale(lang), { style: 'percent', maximumFractionDigits: 0 }).format(share)
}

/** Does users come back: the workout funnel, weekly cohorts and regulars who stopped. */
export function AdminRetentionPage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.retention.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.retention.subtitle')}</p>
        </div>
      </BackHeader>
      <FunnelCard />
      <CohortCard />
      <ChurnedCard />
    </div>
  )
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="text-[15px] font-medium">{title}</h2>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  )
}

function FunnelCard() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: users, isPending, isError } = useAdminUsers()
  const steps = useMemo(() => workoutFunnel(users ?? []), [users])

  return (
    <Card title={t('admin.retention.funnel')} hint={t('admin.retention.funnelHint')}>
      {isPending ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {steps.map((s, i) => {
            const prev = steps[i - 1]
            const fromPrev = prev && prev.count ? s.count / prev.count : null
            return (
              <BarRow
                key={s.min}
                label={s.min === 0 ? t('admin.retention.registered') : t('admin.retention.reachedWorkout', { count: s.min })}
                value={s.count}
                max={steps[0].count}
                valueText={String(s.count)}
                sub={
                  s.min === 0
                    ? undefined
                    : `${t('admin.retention.ofAll', { share: percent(s.share, lang) })}${
                        fromPrev !== null && i > 1 ? ` · ${t('admin.retention.ofPrev', { share: percent(fromPrev, lang) })}` : ''
                      }`
                }
              />
            )
          })}
        </div>
      )}
    </Card>
  )
}

/** Sequential single-hue scale: the brand lime mixed into the card colour by share. */
function cellStyle(share: number): CSSProperties {
  const mix = Math.round(8 + share * 92)
  return { background: `color-mix(in oklch, var(--primary) ${mix}%, var(--card))` }
}

function CohortCard() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: cells, isPending, isError } = useAdminRetention(WEEKS)
  const rows = useMemo(() => cohortRows(cells ?? [], WEEKS), [cells])
  const average = useMemo(() => averageRetention(rows, WEEKS), [rows])
  const week = (d: string) => format(parseDay(d), 'd MMM', { locale: dateLocale(lang) })

  const cell = (share: number | null, count: number | null, size: number, key: string) =>
    share === null ? (
      <td key={key} className="p-0.5" />
    ) : (
      <td key={key} className="p-0.5">
        <span
          className={`tabular flex h-8 min-w-9 items-center justify-center rounded-md text-[11px] ${
            share >= 0.5 ? 'text-primary-foreground' : 'text-foreground'
          }`}
          style={cellStyle(share)}
          title={count === null ? undefined : t('admin.retention.cellTitle', { active: count, size })}
        >
          {percent(share, lang)}
        </span>
      </td>
    )

  return (
    <Card title={t('admin.retention.cohorts')} hint={t('admin.retention.cohortsHint')}>
      {isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('admin.retention.noCohorts')}</p>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="border-separate border-spacing-0 text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-card pr-2 text-left font-medium">
                  {t('admin.retention.cohortCol')}
                </th>
                <th scope="col" className="px-1 text-right font-medium">
                  {t('admin.retention.sizeCol')}
                </th>
                {Array.from({ length: WEEKS }, (_, i) => (
                  <th key={i} scope="col" className="px-0.5 text-center font-medium">
                    {t('admin.retention.weekCol', { n: i })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="sticky left-0 z-10 bg-card py-1 pr-2 text-left font-medium">
                  {t('admin.retention.average')}
                </th>
                <td className="px-1" />
                {average.map((share, i) => cell(share, null, 0, `avg-${i}`))}
              </tr>
              {rows.map((r: CohortRow) => (
                <tr key={r.cohort}>
                  <th scope="row" className="sticky left-0 z-10 bg-card pr-2 text-left font-normal whitespace-nowrap">
                    {week(r.cohort)}
                  </th>
                  <td className="tabular px-1 text-right text-muted-foreground">{r.size}</td>
                  {r.weeks.map((share, i) => cell(share, r.counts[i], r.size, `${r.cohort}-${i}`))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function ChurnedCard() {
  const { t } = useTranslation()
  const { data: users, isPending, isError } = useAdminUsers()
  const lastActive = useLastActiveLabel()
  const [now] = useState(() => Date.now())
  const churned = useMemo(() => churnedUsers(users ?? [], now), [users, now])

  return (
    <Card title={t('admin.retention.churned')} hint={t('admin.retention.churnedHint')}>
      {isPending ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
      ) : churned.length === 0 ? (
        <EmptyState icon={UserCheck} title={t('admin.retention.noChurned')} />
      ) : (
        <ul className="-mx-4 divide-y border-t">
          {churned.map((u) => (
            <li key={u.id}>
              <Link to={`/admin/users/${u.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50">
                <UserAvatar name={u.displayName} src={u.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.displayName || '—'}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t('admin.workoutsCount', { count: u.workoutsCount })} · {lastActive(u, now)}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
