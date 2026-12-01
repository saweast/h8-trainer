import { format } from 'date-fns'
import { ChevronRight, History, SearchX, Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/common/EmptyState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/features/auth/authContext'
import { WorkoutList } from '@/features/workout/WorkoutList'
import { currentLanguage } from '@/i18n'
import { dateLocale, relativeDay } from '@/lib/dates'
import {
  useAdminAthleteWorkouts,
  useAdminTrainerClients,
  useAdminUser,
  useSetCanBeTrainer,
  type AdminUserDetail,
  type ContentKind,
} from './api'
import { AccountActions, BlockStatus } from './AccountActions'
import { BackHeader } from './BackHeader'
import { useLastActiveLabel } from './lastActive'
import { BlockedBadge, RoleBadges } from './RoleBadges'

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col rounded-2xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}

/** One user: activity, trainer permission, own workouts, clients and what they created. */
export function AdminUserPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { userId } = useParams()
  const { data: user, isPending, isError } = useAdminUser(userId)
  const setCanBeTrainer = useSetCanBeTrainer()
  const lastActive = useLastActiveLabel()
  const [now] = useState(() => Date.now())
  const { user: me } = useAuth()

  if (isPending) return <Skeleton className="h-64 rounded-2xl" />
  if (isError || !user) {
    return (
      <div className="flex flex-col gap-4">
        <BackHeader fallback="/admin/users">
          <span />
        </BackHeader>
        <EmptyState icon={SearchX} title={isError ? t('admin.loadError') : t('admin.user.notFound')} />
      </div>
    )
  }

  const registered = format(new Date(user.createdAt), lang === 'en' ? 'MMM d, yyyy' : 'd MMM yyyy', { locale: dateLocale(lang) })
  const lastWorkout = user.lastWorkoutAt
    ? relativeDay(new Date(user.lastWorkoutAt), new Date(now), lang, { today: t('common.today'), yesterday: t('common.yesterday') })
    : null

  return (
    <div className="flex flex-col gap-4">
      <BackHeader fallback="/admin/users">
        <UserAvatar name={user.displayName} src={user.avatarUrl} />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading flex items-center gap-1.5 text-lg leading-tight">
            <span className="truncate">{user.displayName || '—'}</span>
            <RoleBadges isAdmin={user.isAdmin} isTrainer={user.isTrainer} />
            {user.blockedAt ? <BlockedBadge /> : null}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            {t('admin.user.registered', { date: registered })} · {lastActive(user, now)}
          </p>
        </div>
      </BackHeader>

      <BlockStatus user={user} />

      {user.trainers.length ? (
        <p className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">{t('admin.user.trainers')}</span>
          {user.trainers.map((tr) => (
            <Link
              key={tr.id}
              to={`/admin/users/${tr.id}`}
              className="rounded-full bg-trainer-muted px-2 py-0.5 text-xs font-medium text-trainer-text hover:underline"
            >
              {tr.displayName}
            </Link>
          ))}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Stat
          label={t('admin.user.workouts')}
          value={String(user.workoutsCount)}
          note={user.workoutsWithTrainer ? t('admin.overview.withTrainerCount', { count: user.workoutsWithTrainer }) : undefined}
        />
        <Stat
          label={t('admin.user.sessions')}
          value={String(user.sessionsCount)}
          note={user.clientsCount ? t('admin.clientsCount', { count: user.clientsCount }) : undefined}
        />
        <Stat label={t('admin.user.lastWorkout')} value={lastWorkout ?? '—'} />
        <Stat
          label={t('admin.user.openedDays')}
          value={String(user.openedDays30)}
          note={user.lastOpenedOn ? t('admin.user.last30') : t('admin.user.neverOpened')}
        />
      </div>

      <label className="flex items-start gap-3 rounded-2xl border bg-card p-4">
        <div className="flex-1">
          <p className="text-sm font-medium">{t('admin.canBeTrainer')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.canBeTrainerHint')}</p>
        </div>
        <Switch
          checked={user.canBeTrainer}
          onCheckedChange={(allowed) =>
            setCanBeTrainer.mutate({ userId: user.id, allowed }, { onError: () => toast.error(t('profile.saveError')) })
          }
          aria-label={t('admin.canBeTrainer')}
        />
      </label>

      <CreatedSection user={user} />
      {user.canBeTrainer || user.clientsCount ? <ClientsSection userId={user.id} /> : null}
      <OwnWorkoutsSection athleteId={user.athleteId} />
      {user.isAdmin || user.id === me?.id ? null : <AccountActions user={user} />}
    </div>
  )
}

function CreatedSection({ user }: { user: AdminUserDetail }) {
  const { t } = useTranslation()
  const items: { kind: ContentKind; label: string; count: number; note?: string }[] = [
    { kind: 'exercise', label: t('admin.content.kinds_exercise'), count: user.customExercises },
    { kind: 'template', label: t('admin.content.kinds_template'), count: user.templates },
    { kind: 'program', label: t('admin.content.kinds_program'), count: user.programs },
    {
      kind: 'plan',
      label: t('admin.content.kinds_plan'),
      count: user.planTemplates + user.clientPlans,
      note: user.clientPlans ? t('admin.user.plansNote', { templates: user.planTemplates, clients: user.clientPlans }) : undefined,
    },
  ]
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('admin.user.created')}</h2>
      <ul className="divide-y rounded-2xl border bg-card">
        {items.map((item) => (
          <li key={item.kind}>
            {item.count ? (
              <Link
                to={`/admin/content?user=${user.id}&kind=${item.kind}`}
                className="flex min-h-12 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-secondary/50"
              >
                <span className="flex-1 text-sm">
                  {item.label}
                  {item.note ? <span className="block text-xs text-muted-foreground">{item.note}</span> : null}
                </span>
                <span className="tabular text-sm font-medium">{item.count}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            ) : (
              <div className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-muted-foreground">
                <span className="flex-1 text-sm">{item.label}</span>
                <span className="tabular text-sm">0</span>
                <span className="size-4 shrink-0" aria-hidden />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function ClientsSection({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: clients, isPending, isError } = useAdminTrainerClients(userId)
  const [today] = useState(() => new Date())
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('admin.clientsTitle')}</h2>
      {isPending ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : isError ? (
        <EmptyState icon={Users} title={t('admin.loadError')} />
      ) : clients.length === 0 ? (
        <p className="rounded-2xl border bg-card px-4 py-5 text-center text-sm text-muted-foreground">{t('admin.noClients')}</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {clients.map((c) => (
            <li key={c.athleteId}>
              <Link
                to={`/admin/users/${userId}/clients/${c.athleteId}`}
                className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50"
              >
                <UserAvatar name={c.displayName} src={c.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{c.displayName}</span>
                    <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                      {c.hasAccount ? t('admin.invited') : t('trainer.noAccount')}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {c.lastWorkoutAt
                      ? `${t('admin.workoutsCount', { count: c.workoutsCount })} · ${relativeDay(new Date(c.lastWorkoutAt), today, lang, {
                          today: t('common.today'),
                          yesterday: t('common.yesterday'),
                        })}`
                      : t('trainer.noWorkouts')}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OwnWorkoutsSection({ athleteId }: { athleteId: string | null }) {
  const { t } = useTranslation()
  const { data: workouts, isPending, isError } = useAdminAthleteWorkouts(athleteId ?? undefined)
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('admin.user.ownWorkouts')}</h2>
      {!athleteId ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('trainer.noWorkouts')}</p>
      ) : isPending ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : isError ? (
        <EmptyState icon={History} title={t('admin.loadError')} />
      ) : workouts.length === 0 ? (
        <p className="rounded-2xl border bg-card px-4 py-5 text-center text-sm text-muted-foreground">{t('trainer.noWorkouts')}</p>
      ) : (
        <>
          <WorkoutList workouts={workouts} hrefFor={(id) => `/admin/workouts/${id}`} />
          {workouts.length >= 50 ? <p className="text-center text-xs text-muted-foreground">{t('admin.user.latest50')}</p> : null}
        </>
      )}
    </section>
  )
}
