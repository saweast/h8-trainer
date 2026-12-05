import { format } from 'date-fns'
import { Check, Megaphone, Plus, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { AnnouncementCard } from '@/features/announcements/AnnouncementCard'
import { currentLanguage, LANGUAGE_LABELS, LANGUAGES } from '@/i18n'
import {
  announcementStatus,
  AUDIENCES,
  fromLocalInput,
  isValidAnnouncementLink,
  toLocalInput,
  type AnnouncementAudience,
  type AnnouncementStatus,
} from '@/lib/announcements'
import { dateLocale } from '@/lib/dates'
import { cn } from '@/lib/utils'
import {
  useAdminAnnouncements,
  useAdminUsers,
  useAnnouncementAudience,
  useDeleteAnnouncement,
  useSaveAnnouncement,
  type AdminAnnouncement,
  type AnnouncementDraft,
} from './api'
import { BackHeader } from './BackHeader'

const STATUSES: AnnouncementStatus[] = ['active', 'scheduled', 'ended']
const TITLE_MAX = 80
const BODY_MAX = 1000

function emptyDraft(over: Partial<AnnouncementDraft> = {}): AnnouncementDraft {
  return {
    id: null,
    title: '',
    body: '',
    linkUrl: '',
    linkLabel: '',
    important: false,
    audience: 'all',
    audienceUsers: [],
    audienceTrainer: null,
    lang: null,
    startsAt: null,
    endsAt: null,
    ...over,
  }
}

function draftOf(a: AdminAnnouncement): AnnouncementDraft {
  return {
    id: a.id,
    title: a.title,
    body: a.body,
    linkUrl: a.linkUrl ?? '',
    linkLabel: a.linkLabel ?? '',
    important: a.important,
    audience: a.audience,
    audienceUsers: a.audienceUsers,
    audienceTrainer: a.audienceTrainer,
    lang: a.lang,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
  }
}

/** Announcements: what's live, scheduled and over, with reach; create and edit in a drawer. */
export function AdminAnnouncementsPage() {
  const { t } = useTranslation()
  const { data, isPending, isError } = useAdminAnnouncements()
  const [params, setParams] = useSearchParams()
  // "Notify clients" links from a trainer's page open the editor already aimed at their clients.
  const [draft, setDraft] = useState<AnnouncementDraft | null>(() =>
    params.get('new') === 'trainer_clients' && params.get('trainer')
      ? emptyDraft({ audience: 'trainer_clients', audienceTrainer: params.get('trainer') })
      : null,
  )
  const [now] = useState(() => Date.now())

  const groups = useMemo(() => {
    const by: Record<AnnouncementStatus, AdminAnnouncement[]> = { active: [], scheduled: [], ended: [] }
    for (const a of data ?? []) by[announcementStatus(a, now)].push(a)
    return by
  }, [data, now])

  const close = () => {
    setDraft(null)
    if (params.has('new')) setParams({}, { replace: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.announcements.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.announcements.subtitle')}</p>
        </div>
        <Button size="sm" className="-mr-1 h-9 rounded-full px-3" onClick={() => setDraft(emptyDraft())}>
          <Plus aria-hidden />
          {t('admin.announcements.new')}
        </Button>
      </BackHeader>

      {isPending ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : isError ? (
        <EmptyState icon={Megaphone} title={t('admin.loadError')} />
      ) : !data.length ? (
        <EmptyState icon={Megaphone} title={t('admin.announcements.empty')} body={t('admin.announcements.emptyHint')} />
      ) : (
        STATUSES.filter((s) => groups[s].length).map((s) => (
          <section key={s} className="flex flex-col gap-2">
            <h2 className="text-xs font-medium text-muted-foreground">{t(`admin.announcements.status_${s}`)}</h2>
            <ul className="flex flex-col gap-2">
              {groups[s].map((a) => (
                <AnnouncementRow key={a.id} announcement={a} onOpen={() => setDraft(draftOf(a))} />
              ))}
            </ul>
          </section>
        ))
      )}

      <Drawer open={draft !== null} onOpenChange={(open) => !open && close()}>
        <DrawerContent className="mx-auto max-h-[94dvh] max-w-md">
          {draft ? <Editor key={draft.id ?? 'new'} initial={draft} onDone={close} /> : null}
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function useAudienceLabel() {
  const { t } = useTranslation()
  return (a: Pick<AdminAnnouncement, 'audience' | 'audienceUsers' | 'audienceTrainerName' | 'lang'>) =>
    [
      a.audience === 'users'
        ? t('admin.announcements.audience_users_n', { count: a.audienceUsers.length })
        : a.audience === 'trainer_clients'
          ? t('admin.announcements.audience_trainer_clients_of', { name: a.audienceTrainerName ?? '—' })
          : t(`admin.announcements.audience_${a.audience}`),
      a.lang ? a.lang.toUpperCase() : null,
    ]
      .filter(Boolean)
      .join(' · ')
}

function AnnouncementRow({ announcement: a, onOpen }: { announcement: AdminAnnouncement; onOpen: () => void }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const audienceLabel = useAudienceLabel()
  const when = (iso: string) => format(new Date(iso), 'd MMM, HH:mm', { locale: dateLocale(lang) })
  const pct = a.audienceSize ? Math.round((a.seen / a.audienceSize) * 100) : 0

  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1.5 rounded-2xl border bg-card p-4 text-left transition-colors hover:bg-secondary/50">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{a.title}</span>
          {a.important ? (
            <span className="shrink-0 rounded-full bg-[var(--warning-muted)] px-1.5 py-0.5 text-[10px] text-[var(--warning-text)]">
              {t('admin.announcements.important')}
            </span>
          ) : null}
        </span>
        {a.body ? <span className="line-clamp-2 text-xs text-muted-foreground">{a.body}</span> : null}
        <span className="text-xs text-muted-foreground">{audienceLabel(a)}</span>
        <span className="text-xs text-muted-foreground">
          {a.endsAt ? `${when(a.startsAt)} – ${when(a.endsAt)}` : t('admin.announcements.from', { date: when(a.startsAt) })}
        </span>
        <span className="tabular text-xs">
          {t('admin.announcements.stats', { audience: a.audienceSize, seen: a.seen, pct, dismissed: a.dismissed })}
        </span>
      </button>
    </li>
  )
}

function Editor({ initial, onDone }: { initial: AnnouncementDraft; onDone: () => void }) {
  const { t } = useTranslation()
  const save = useSaveAnnouncement()
  const remove = useDeleteAnnouncement()
  const { data: users } = useAdminUsers()
  const [d, setD] = useState<AnnouncementDraft>(initial)
  const [query, setQuery] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const reach = useAnnouncementAudience(d.audience, d.audienceUsers, d.audienceTrainer, d.lang)
  const set = <K extends keyof AnnouncementDraft>(key: K, value: AnnouncementDraft[K]) => setD((old) => ({ ...old, [key]: value }))

  const trainers = (users ?? []).filter((u) => u.canBeTrainer || u.clientsCount > 0)
  const nameOf = (id: string) => users?.find((u) => u.id === id)?.displayName ?? '…'
  const q = query.trim().toLocaleLowerCase('uk')
  const matches = q
    ? (users ?? []).filter((u) => !d.audienceUsers.includes(u.id) && u.displayName.toLocaleLowerCase('uk').includes(q)).slice(0, 6)
    : []

  const problem = !d.title.trim()
    ? t('admin.announcements.needTitle')
    : !isValidAnnouncementLink(d.linkUrl)
      ? t('admin.announcements.badLink')
      : d.audience === 'users' && !d.audienceUsers.length
        ? t('admin.announcements.needUsers')
        : d.audience === 'trainer_clients' && !d.audienceTrainer
          ? t('admin.announcements.needTrainer')
          : d.endsAt && new Date(d.endsAt).getTime() <= (d.startsAt ? new Date(d.startsAt).getTime() : openedAt)
            ? t('admin.announcements.badWindow')
            : null

  const submit = () =>
    save.mutate(d, {
      onSuccess: () => {
        toast.success(t('admin.announcements.saved'))
        onDone()
      },
      onError: () => toast.error(t('admin.account.error')),
    })

  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">
          {d.id ? t('admin.announcements.edit') : t('admin.announcements.new')}
        </DrawerTitle>
        <DrawerDescription>{t('admin.announcements.editorHint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <Field label={t('admin.announcements.titleField')} counter={`${d.title.length}/${TITLE_MAX}`}>
          <Input value={d.title} maxLength={TITLE_MAX} onChange={(e) => set('title', e.target.value)} className="h-11 rounded-xl" />
        </Field>
        <Field label={t('admin.announcements.bodyField')} counter={`${d.body.length}/${BODY_MAX}`}>
          <Textarea value={d.body} rows={4} onChange={(e) => set('body', e.target.value.slice(0, BODY_MAX))} className="rounded-xl" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('admin.announcements.linkUrl')}>
            <Input value={d.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="/profile, https://…" className="h-11 rounded-xl" />
          </Field>
          <Field label={t('admin.announcements.linkLabel')}>
            <Input value={d.linkLabel} maxLength={40} onChange={(e) => set('linkLabel', e.target.value)} className="h-11 rounded-xl" />
          </Field>
        </div>
        <label className="flex items-start gap-3 rounded-xl border p-3">
          <div className="flex-1">
            <p className="text-sm font-medium">{t('admin.announcements.important')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.announcements.importantHint')}</p>
          </div>
          <Switch checked={d.important} onCheckedChange={(v) => set('important', v)} aria-label={t('admin.announcements.important')} />
        </label>

        <div className="flex flex-col gap-2">
          <p className="text-sm">{t('admin.announcements.audience')}</p>
          <div className="flex flex-wrap gap-1.5">
            {AUDIENCES.map((a: AnnouncementAudience) => (
              <Chip key={a} active={d.audience === a} onClick={() => set('audience', a)}>
                {t(`admin.announcements.audience_${a}`)}
              </Chip>
            ))}
          </div>

          {d.audience === 'users' ? (
            <div className="flex flex-col gap-2 rounded-xl border p-3">
              {d.audienceUsers.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {d.audienceUsers.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => set('audienceUsers', d.audienceUsers.filter((u) => u !== id))}
                      className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs"
                    >
                      {nameOf(id)}
                      <X className="size-3" aria-label={t('common.remove')} />
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('admin.search')} className="h-10 rounded-xl pl-9" />
              </div>
              {matches.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    set('audienceUsers', [...d.audienceUsers, u.id])
                    setQuery('')
                  }}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary"
                >
                  <Plus className="size-3.5 text-muted-foreground" aria-hidden />
                  {u.displayName || '—'}
                </button>
              ))}
            </div>
          ) : null}

          {d.audience === 'trainer_clients' ? (
            <div className="flex flex-col gap-1 rounded-xl border p-2">
              {trainers.length === 0 ? (
                <p className="p-2 text-xs text-muted-foreground">{t('admin.trainers.empty')}</p>
              ) : (
                trainers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => set('audienceTrainer', u.id)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm',
                      d.audienceTrainer === u.id ? 'bg-[var(--lime-muted)]' : 'hover:bg-secondary',
                    )}
                  >
                    <span className="flex-1 truncate">{u.displayName || '—'}</span>
                    <span className="text-xs text-muted-foreground">{t('admin.clientsCount', { count: u.clientsCount })}</span>
                    {d.audienceTrainer === u.id ? <Check className="size-4" aria-hidden /> : null}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm">{t('admin.announcements.lang')}</p>
          <SegmentedControl
            value={d.lang ?? 'any'}
            onChange={(v) => set('lang', v === 'any' ? null : v)}
            ariaLabel={t('admin.announcements.lang')}
            options={[
              { value: 'any' as const, label: t('admin.announcements.langAny') },
              ...LANGUAGES.map((value) => ({ value, label: LANGUAGE_LABELS[value] })),
            ]}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label={t('admin.announcements.startsAt')}>
            <Input
              type="datetime-local"
              value={toLocalInput(d.startsAt)}
              onChange={(e) => set('startsAt', fromLocalInput(e.target.value))}
              className="h-11 rounded-xl"
            />
          </Field>
          <Field label={t('admin.announcements.endsAt')}>
            <Input
              type="datetime-local"
              value={toLocalInput(d.endsAt)}
              onChange={(e) => set('endsAt', fromLocalInput(e.target.value))}
              className="h-11 rounded-xl"
            />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{t('admin.announcements.windowHint')}</p>

        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">{t('admin.announcements.preview')}</p>
          <AnnouncementCard
            announcement={{ title: d.title, body: d.body, linkUrl: d.linkUrl.trim() || null, linkLabel: d.linkLabel.trim() || null, important: d.important }}
            onDismiss={() => undefined}
          />
          <p className="text-xs text-muted-foreground">
            {reach.data === undefined ? '…' : t('admin.announcements.reach', { count: reach.data })}
          </p>
        </div>

        {problem ? <p className="text-xs text-[var(--warning-text)]">{problem}</p> : null}
        <Button size="touch" disabled={problem !== null || save.isPending} onClick={submit}>
          {d.id ? t('admin.announcements.save') : t('admin.announcements.publish')}
        </Button>
        {d.id ? (
          confirmDelete ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="touch" onClick={() => setConfirmDelete(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                size="touch"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(d.id!, {
                    onSuccess: () => {
                      toast.success(t('admin.announcements.deleted'))
                      onDone()
                    },
                    onError: () => toast.error(t('admin.account.error')),
                  })
                }
              >
                {t('admin.announcements.deleteConfirm')}
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="touch" className="text-[var(--danger-text)]" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden />
              {t('admin.announcements.delete')}
            </Button>
          )
        ) : null}
      </div>
    </>
  )
}

function Field({ label, counter, children }: { label: string; counter?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="flex justify-between gap-2">
        <span>{label}</span>
        {counter ? <span className="tabular text-xs text-muted-foreground">{counter}</span> : null}
      </span>
      {children}
    </label>
  )
}
