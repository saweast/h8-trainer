import { format } from 'date-fns'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { EmptyState } from '@/components/common/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { exerciseName } from '@/data/exercises'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import { useAdminDataQuality } from './api'
import { BackHeader } from './BackHeader'

/** Read-only report of records that look wrong; owners or trainers fix them. */
export function AdminQualityPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data, isPending, isError } = useAdminDataQuality()
  const [now] = useState(() => Date.now())
  const when = (iso: string) => format(new Date(iso), lang === 'en' ? 'MMM d, HH:mm' : 'd MMM, HH:mm', { locale: dateLocale(lang) })
  const kg = t('workout.kg')

  return (
    <div className="flex flex-col gap-4">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.quality.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.quality.subtitle')}</p>
        </div>
      </BackHeader>

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={ShieldCheck} title={t('admin.loadError')} />
      ) : (
        <>
          <Section title={t('admin.quality.stuck')} hint={t('admin.quality.stuckHint')} count={data.stuck.length}>
            {data.stuck.map((w) => (
              <Row
                key={w.id}
                to={`/admin/workouts/${w.id}`}
                title={`${w.athlete_name} · ${w.title || t('workout.untitled')}`}
                sub={[
                  t('admin.quality.idleFor', { count: Math.round((now - new Date(w.last_activity_at).getTime()) / 60_000) }),
                  t('admin.overview.liveSets', { count: Number(w.done_sets) }),
                  w.trainer_name ? t('admin.overview.liveWithTrainer', { name: w.trainer_name }) : null,
                  t('admin.quality.startedAt', { when: when(w.started_at) }),
                ]}
              />
            ))}
          </Section>

          <Section title={t('admin.quality.empty')} hint={t('admin.quality.emptyHint')} count={data.empty.length}>
            {data.empty.map((w) => (
              <Row
                key={w.id}
                to={`/admin/workouts/${w.id}`}
                title={`${w.athlete_name} · ${w.title || t('workout.untitled')}`}
                sub={[when(w.started_at), w.charged ? t('admin.quality.charged') : null]}
              />
            ))}
          </Section>

          <Section title={t('admin.quality.outliers')} hint={t('admin.quality.outliersHint')} count={data.outliers.length}>
            {data.outliers.map((o) => (
              <Row
                key={o.set_id}
                to={`/admin/workouts/${o.workout_id}`}
                title={`${o.athlete_name} · ${exerciseName({ slug: o.slug, name: o.exercise_name }, lang)}`}
                sub={[
                  `${Number(o.weight_kg)} ${kg} × ${o.reps}`,
                  o.reason === 'jump'
                    ? t('admin.quality.reason_jump', { prev: Number(o.prev_best) })
                    : t(`admin.quality.reason_${o.reason}`),
                  when(o.started_at),
                ]}
                warn
              />
            ))}
          </Section>

          <Section title={t('admin.quality.similar')} hint={t('admin.quality.similarHint')} count={data.similar_clients.length}>
            {data.similar_clients.map((g) => (
              <li key={`${g.trainer_id}:${g.name}`} className="flex flex-col gap-1.5 px-4 py-3">
                <p className="text-sm font-medium">
                  {g.name.trim()} <span className="font-normal text-muted-foreground">× {g.clients.length}</span>
                </p>
                <p className="text-xs text-muted-foreground">{t('admin.trainerOf', { name: g.trainer_name })}</p>
                <div className="flex flex-wrap gap-1.5">
                  {g.clients.map((c) => (
                    <Link
                      key={c.athlete_id}
                      to={`/admin/users/${g.trainer_id}/clients/${c.athlete_id}`}
                      className="rounded-full bg-secondary px-2 py-0.5 text-xs hover:underline"
                    >
                      {c.name.trim()} · {c.has_account ? t('admin.invited') : t('trainer.noAccount')}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </Section>
        </>
      )}
    </div>
  )
}

function Section({ title, hint, count, children }: { title: string; hint: string; count: number; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="flex items-center gap-2 text-[15px] font-medium">
          {title}
          <span
            className={`tabular rounded-full px-2 py-0.5 text-xs ${
              count ? 'bg-[var(--warning-muted)] text-[var(--warning-text)]' : 'bg-secondary text-muted-foreground'
            }`}
          >
            {count >= 100 ? '100+' : count}
          </span>
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      {count === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-[var(--lime-text)]" aria-hidden />
          {t('admin.quality.clean')}
        </p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">{children}</ul>
      )}
    </section>
  )
}

function Row({ to, title, sub, warn = false }: { to: string; title: string; sub: (string | null)[]; warn?: boolean }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className={`truncate text-xs ${warn ? 'text-[var(--warning-text)]' : 'text-muted-foreground'}`}>
            {sub.filter(Boolean).join(' · ')}
          </p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  )
}
