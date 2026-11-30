import { CalendarRange, Dumbbell, FileStack, LayoutList, Repeat, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { currentLanguage } from '@/i18n'
import { relativeDay } from '@/lib/dates'
import { useAdminContent, useAdminUser, type AdminContentItem, type ContentKind } from './api'
import { BackHeader } from './BackHeader'

const KINDS: ContentKind[] = ['exercise', 'template', 'program', 'plan']
const KIND_ICON = { exercise: Dumbbell, template: LayoutList, program: Repeat, plan: CalendarRange } as const

function isKind(value: string | null): value is ContentKind {
  return value !== null && (KINDS as string[]).includes(value)
}

/** What users created — custom exercises, templates, programs, plans — newest first. */
export function AdminContentPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const kindParam = params.get('kind')
  const kind = isKind(kindParam) ? kindParam : null
  const ownerId = params.get('user')
  const { data: owner } = useAdminUser(ownerId ?? undefined)
  const content = useAdminContent(kind, ownerId)
  const items = content.data?.pages.flat() ?? []

  const setParam = (key: 'kind' | 'user', value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.content.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.content.subtitle')}</p>
        </div>
      </BackHeader>

      {ownerId ? (
        <div className="flex items-center gap-2 rounded-2xl border bg-card py-2 pr-2 pl-3">
          <UserAvatar name={owner?.displayName ?? ''} src={owner?.avatarUrl} className="size-7" />
          <Link to={`/admin/users/${ownerId}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
            {owner?.displayName ?? '…'}
          </Link>
          <Button variant="ghost" size="icon-sm" onClick={() => setParam('user', null)} aria-label={t('admin.content.allUsers')}>
            <X />
          </Button>
        </div>
      ) : null}

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label={t('admin.content.kind')}>
        <Chip active={kind === null} onClick={() => setParam('kind', null)}>
          {t('common.all')}
        </Chip>
        {KINDS.map((k) => (
          <Chip
            key={k}
            active={kind === k}
            onClick={() => setParam('kind', k)}
            // A filter opened from a link may sit past the screen edge: bring it into view.
            ref={kind === k ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}
          >
            {t(`admin.content.chip_${k}`)}
          </Chip>
        ))}
      </div>

      {content.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : content.isError ? (
        <EmptyState icon={FileStack} title={t('admin.loadError')} />
      ) : items.length === 0 ? (
        <EmptyState icon={FileStack} title={t('admin.content.empty')} />
      ) : (
        <>
          <ul className="divide-y rounded-2xl border bg-card">
            {items.map((item) => (
              <ContentRow key={`${item.kind}:${item.id}`} item={item} showOwner={!ownerId} />
            ))}
          </ul>
          {content.hasNextPage ? (
            <Button
              variant="secondary"
              size="touch"
              onClick={() => void content.fetchNextPage()}
              disabled={content.isFetchingNextPage}
            >
              {t('admin.content.more')}
            </Button>
          ) : null}
        </>
      )}
    </div>
  )
}

function ContentRow({ item, showOwner }: { item: AdminContentItem; showOwner: boolean }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const [today] = useState(() => new Date())
  const Icon = KIND_ICON[item.kind]
  const when = relativeDay(new Date(item.createdAt), today, lang, { today: t('common.today'), yesterday: t('common.yesterday') })

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{item.name}</span>
          {item.info.archived ? (
            <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
              {t('admin.content.archived')}
            </span>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {t(`admin.content.kind_${item.kind}`)} · {details(item, t)}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          {showOwner ? (
            <>
              <Link to={`/admin/users/${item.ownerId}`} className="truncate font-medium text-foreground hover:underline">
                {item.ownerName || '—'}
              </Link>
              <span aria-hidden>·</span>
            </>
          ) : null}
          <span className="shrink-0">{when}</span>
        </p>
      </div>
    </li>
  )
}

function details(item: AdminContentItem, t: (key: string, options?: Record<string, unknown>) => string): string {
  const i = item.info
  switch (item.kind) {
    case 'exercise':
      return [
        i.muscle_group ? t(`muscle.${i.muscle_group}`) : null,
        i.equipment ? t(`equipment.${i.equipment}`) : null,
        t('admin.content.usedInWorkouts', { count: i.uses ?? 0 }),
      ]
        .filter(Boolean)
        .join(' · ')
    case 'template':
      return [
        t('admin.content.exercisesCount', { count: i.exercises ?? 0 }),
        t('admin.content.usedInWorkouts', { count: i.uses ?? 0 }),
      ].join(' · ')
    case 'program':
      return t('admin.content.templatesCount', { count: i.templates ?? 0 })
    case 'plan':
      return [
        t('admin.content.weeksCount', { count: i.weeks ?? 0 }),
        t('admin.content.daysCount', { count: i.days ?? 0 }),
        i.athlete_name ? t('admin.content.forClient', { name: i.athlete_name }) : t('admin.content.planTemplate'),
      ].join(' · ')
  }
}
