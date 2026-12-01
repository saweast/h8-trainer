import { format } from 'date-fns'
import { ArrowUpDown, ChevronRight, Download, Search, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { matchesFilter, sortUsers, type UserFilter, type UserSort } from '@/lib/adminUsers'
import { downloadCsv } from '@/lib/csv'
import { useAdminUsers, useSetCanBeTrainer, type AdminUser } from './api'
import { BackHeader } from './BackHeader'
import { usersCsv } from './csvExports'
import { useLastActiveLabel } from './lastActive'
import { BlockedBadge, RoleBadges } from './RoleBadges'

const FILTERS: UserFilter[] = ['all', 'trainers', 'new', 'inactive', 'blocked']
const SORTS: UserSort[] = ['active', 'newest', 'workouts', 'name']

/** Every registered user: search, filters, sorting, CSV; the admin decides who may become a trainer. */
export function AdminUsersPage() {
  const { t } = useTranslation()
  const { data: users, isPending, isError } = useAdminUsers()
  const setCanBeTrainer = useSetCanBeTrainer()
  const lastActive = useLastActiveLabel()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<UserFilter>('all')
  const [sort, setSort] = useState<UserSort>('active')
  const [now] = useState(() => Date.now())

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f, (users ?? []).filter((u) => matchesFilter(u, f, now)).length])),
    [users, now],
  ) as Record<UserFilter, number>

  const q = query.trim().toLocaleLowerCase('uk')
  const shown = sortUsers(
    (users ?? []).filter((u) => matchesFilter(u, filter, now) && (!q || u.displayName.toLocaleLowerCase('uk').includes(q))),
    sort,
  )

  const toggle = (userId: string, allowed: boolean) =>
    setCanBeTrainer.mutate({ userId, allowed }, { onError: () => toast.error(t('profile.saveError')) })

  const exportCsv = () => downloadCsv(`h8-users-${format(new Date(), 'yyyy-MM-dd')}.csv`, usersCsv(shown, t))

  const counters = (u: AdminUser) =>
    [
      t('admin.workoutsCount', { count: u.workoutsCount }),
      u.sessionsCount ? t('admin.users.sessionsCount', { count: u.sessionsCount }) : null,
      u.clientsCount ? t('admin.clientsCount', { count: u.clientsCount }) : null,
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.usersTitle')}</h1>
          {users ? <p className="text-xs text-muted-foreground">{t('admin.usersCount', { count: users.length })}</p> : null}
        </div>
        <Button
          variant="ghost"
          size="icon-touch"
          className="-mr-2"
          onClick={exportCsv}
          disabled={!users || shown.length === 0}
          aria-label={t('admin.users.exportCsv')}
          title={t('admin.users.exportCsv')}
        >
          <Download />
        </Button>
      </BackHeader>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('admin.search')}
          aria-label={t('admin.search')}
          className="h-11 rounded-xl pl-10"
        />
      </div>

      <div className="flex items-center gap-2">
        <div className="-ml-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pl-4 [scrollbar-width:none]" role="group" aria-label={t('admin.users.filter')}>
          {FILTERS.map((f) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {t(`admin.users.filter_${f}`)}
              {users ? <span className="tabular opacity-60">{counts[f]}</span> : null}
            </Chip>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="icon-lg" className="shrink-0 rounded-full" aria-label={t('admin.users.sort')}>
              <ArrowUpDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as UserSort)}>
              {SORTS.map((s) => (
                <DropdownMenuRadioItem key={s} value={s}>
                  {t(`admin.users.sort_${s}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={Users} title={t('admin.loadError')} />
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('admin.noResults')}</p>
      ) : (
        <>
          <p className="px-1 text-xs text-muted-foreground">
            {t('admin.users.sortedBy', { sort: t(`admin.users.sort_${sort}`) })} · {t('admin.users.switchHint')}
          </p>
          <ul className="divide-y rounded-2xl border bg-card">
            {shown.map((u) => (
              <li key={u.id} className="flex min-h-16 items-center gap-2 pr-4">
                <Link
                  to={`/admin/users/${u.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 transition-colors hover:bg-secondary/50"
                >
                  <UserAvatar name={u.displayName} src={u.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{u.displayName || '—'}</span>
                      <RoleBadges isAdmin={u.isAdmin} isTrainer={u.isTrainer} />
                      {u.blockedAt ? <BlockedBadge /> : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{counters(u)}</p>
                    <p className="truncate text-xs text-muted-foreground">{lastActive(u, now)}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
                <Switch
                  checked={u.canBeTrainer}
                  onCheckedChange={(value) => toggle(u.id, value)}
                  aria-label={t('admin.canBeTrainerFor', { name: u.displayName })}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
