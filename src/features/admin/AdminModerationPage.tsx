import { AlertTriangle, Check, Copy, Dumbbell, GitMerge, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { EXERCISE_CATALOG, matchesQuery, type CatalogExercise } from '@/data/exercises'
import { currentLanguage } from '@/i18n'
import { relativeDay } from '@/lib/dates'
import {
  catalogInsertSql,
  catalogJsonLine,
  catalogMatches,
  duplicateGroups,
  SLUG_PATTERN,
  slugify,
  type CatalogMatch,
} from '@/lib/exerciseMatch'
import { cn } from '@/lib/utils'
import { useAdminActions, useAdminCustomExercises, useMergeExercise, type AdminAction, type AdminCustomExercise } from './api'
import { BackHeader } from './BackHeader'

type Filter = 'all' | 'catalog' | 'duplicates'

const catalogSlugs = new Set(EXERCISE_CATALOG.map((e) => e.slug))
const catalogName = (e: CatalogExercise, lang: 'uk' | 'en') => e[lang]

/** Custom exercises: spot duplicates of the catalog, merge them, or prepare a new catalog entry. */
export function AdminModerationPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: customs, isPending, isError } = useAdminCustomExercises()
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const matches = useMemo(
    () => new Map((customs ?? []).map((c) => [c.id, catalogMatches({ name: c.name, muscleGroup: c.muscleGroup }, EXERCISE_CATALOG)])),
    [customs],
  )
  const duplicateIds = useMemo(() => new Set(duplicateGroups(customs ?? []).flat().map((c) => c.id)), [customs])
  const counts: Record<Filter, number> = {
    all: customs?.length ?? 0,
    catalog: (customs ?? []).filter((c) => matches.get(c.id)?.length).length,
    duplicates: duplicateIds.size,
  }
  const shown = (customs ?? []).filter(
    (c) => filter === 'all' || (filter === 'catalog' ? matches.get(c.id)?.length : duplicateIds.has(c.id)),
  )
  const open = customs?.find((c) => c.id === openId) ?? null

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.moderation.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.moderation.subtitle')}</p>
        </div>
      </BackHeader>

      <div className="-ml-4 flex gap-1.5 overflow-x-auto pl-4 [scrollbar-width:none]" role="group" aria-label={t('admin.moderation.filter')}>
        {(['all', 'catalog', 'duplicates'] as const).map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
            {t(`admin.moderation.filter_${f}`)}
            {customs ? <span className="tabular opacity-60">{counts[f]}</span> : null}
          </Chip>
        ))}
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={Dumbbell} title={t('admin.loadError')} />
      ) : shown.length === 0 ? (
        <EmptyState icon={Dumbbell} title={t('admin.moderation.empty')} />
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {shown.map((c) => {
            const best = matches.get(c.id)?.[0]
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(c.id)}
                  className="flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-secondary/50"
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{c.name}</span>
                    {duplicateIds.has(c.id) ? (
                      <span className="shrink-0 rounded-full bg-[var(--warning-muted)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--warning-text)]">
                        {t('admin.moderation.duplicateBadge')}
                      </span>
                    ) : null}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.ownerName || '—'} · {t(`muscle.${c.muscleGroup}`)} · {usageText(c, t)}
                  </span>
                  {best ? (
                    <span className="truncate text-xs text-[var(--lime-text)]">
                      ≈ {catalogName(best.exercise, lang)} · {Math.round(best.score * 100)}%
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ActionsLog />

      <Drawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          {open ? <ExerciseDrawer key={open.id} exercise={open} matches={matches.get(open.id) ?? []} onDone={() => setOpenId(null)} /> : null}
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function usageText(c: AdminCustomExercise, t: (key: string, o?: Record<string, unknown>) => string) {
  return [
    t('admin.content.usedInWorkouts', { count: c.workouts }),
    c.templates ? t('admin.moderation.templatesCount', { count: c.templates }) : null,
    c.planRows ? t('admin.moderation.plansCount', { count: c.planRows }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function ExerciseDrawer({ exercise: c, matches, onDone }: { exercise: AdminCustomExercise; matches: CatalogMatch[]; onDone: () => void }) {
  const { t } = useTranslation()
  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{c.name}</DrawerTitle>
        <DrawerDescription>
          <Link to={`/admin/users/${c.ownerId}`} className="font-medium text-foreground hover:underline">
            {c.ownerName || '—'}
          </Link>{' '}
          · {t(`muscle.${c.muscleGroup}`)} · {t(`equipment.${c.equipment}`)}
          <br />
          {usageText(c, t)}
          {c.athletes > 1 ? ` · ${t('admin.exercises.people', { count: c.athletes })}` : ''}
        </DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <MergeSection exercise={c} matches={matches} onDone={onDone} />
        <NewCatalogSection exercise={c} />
      </div>
    </>
  )
}

function MergeSection({ exercise: c, matches, onDone }: { exercise: AdminCustomExercise; matches: CatalogMatch[]; onDone: () => void }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const merge = useMergeExercise()
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<CatalogExercise | null>(matches[0]?.exercise ?? null)
  const [confirming, setConfirming] = useState(false)

  const results = query.trim()
    ? EXERCISE_CATALOG.filter((e) => matchesQuery(e, query)).slice(0, 8)
    : matches.map((m) => m.exercise)

  const run = () => {
    if (!target) return
    merge.mutate(
      { sourceId: c.id, targetSlug: target.slug },
      {
        onSuccess: (r) => {
          toast.success(
            t('admin.moderation.merged', {
              target: catalogName(target, lang),
              workouts: r.workout_exercises,
              templates: r.template_exercises,
              plans: r.plan_rows,
            }),
          )
          onDone()
        },
        onError: () => toast.error(t('admin.moderation.mergeError')),
      },
    )
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        <GitMerge className="size-4 text-muted-foreground" aria-hidden />
        {t('admin.moderation.mergeTitle')}
      </h3>
      <p className="text-xs text-muted-foreground">{t('admin.moderation.mergeHint')}</p>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('admin.moderation.searchCatalog')}
          aria-label={t('admin.moderation.searchCatalog')}
          className="h-10 rounded-xl pl-9"
        />
      </div>
      {results.length === 0 ? (
        <p className="py-2 text-xs text-muted-foreground">
          {query.trim() ? t('admin.noResults') : t('admin.moderation.noSuggestions')}
        </p>
      ) : (
        <ul className="flex flex-col gap-1" role="radiogroup" aria-label={t('admin.moderation.mergeTitle')}>
          {results.map((e) => {
            const score = matches.find((m) => m.exercise.slug === e.slug)?.score
            const selected = target?.slug === e.slug
            return (
              <li key={e.slug}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setTarget(e)
                    setConfirming(false)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                    selected ? 'border-primary bg-[var(--lime-muted)]' : 'hover:bg-secondary/50',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{catalogName(e, lang)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t(`muscle.${e.muscle}`)} · {t(`equipment.${e.equipment}`)}
                      {score !== undefined ? ` · ${t('admin.moderation.similarity', { pct: Math.round(score * 100) })}` : ''}
                    </span>
                  </span>
                  {selected ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {target && !confirming ? (
        <Button size="touch" variant="secondary" onClick={() => setConfirming(true)}>
          <GitMerge aria-hidden />
          {t('admin.moderation.mergeInto', { name: catalogName(target, lang) })}
        </Button>
      ) : null}

      {target && confirming ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--danger-text)]/40 bg-[var(--danger-muted)] p-3" role="alert">
          <p className="flex gap-2 text-sm text-[var(--danger-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {t('admin.moderation.confirm', {
                source: c.name,
                target: catalogName(target, lang),
                owner: c.ownerName || '—',
                usage: usageText(c, t),
              })}
            </span>
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="touch" className="flex-1" onClick={() => setConfirming(false)} disabled={merge.isPending}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" size="touch" className="flex-1" onClick={run} disabled={merge.isPending}>
              {t('admin.moderation.confirmButton')}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function NewCatalogSection({ exercise: c }: { exercise: AdminCustomExercise }) {
  const { t } = useTranslation()
  const [uk, setUk] = useState(c.name.trim())
  const [en, setEn] = useState('')
  const [slugEdited, setSlugEdited] = useState<string | null>(null)
  const slug = slugEdited ?? slugify(en || uk)

  const entry: CatalogExercise = { slug, muscle: c.muscleGroup, equipment: c.equipment, uk: uk.trim(), en: en.trim() }
  const problem = !entry.uk
    ? t('admin.moderation.needUk')
    : !entry.en
      ? t('admin.moderation.needEn')
      : !SLUG_PATTERN.test(slug)
        ? t('admin.moderation.badSlug')
        : catalogSlugs.has(slug)
          ? t('admin.moderation.slugTaken')
          : null

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t('admin.moderation.copied'))
    } catch {
      toast.error(t('admin.moderation.copyError'))
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t('admin.moderation.newTitle')}</h3>
      <p className="text-xs text-muted-foreground">{t('admin.moderation.newHint')}</p>
      <div className="grid gap-2">
        <Label htmlFor="cat-uk" className="text-xs">
          {t('admin.moderation.nameUk')}
        </Label>
        <Input id="cat-uk" value={uk} onChange={(e) => setUk(e.target.value)} maxLength={80} className="h-10 rounded-xl" />
        <Label htmlFor="cat-en" className="text-xs">
          {t('admin.moderation.nameEn')}
        </Label>
        <Input
          id="cat-en"
          value={en}
          onChange={(e) => setEn(e.target.value)}
          maxLength={80}
          placeholder="Hammer incline press"
          className="h-10 rounded-xl"
        />
        <Label htmlFor="cat-slug" className="text-xs">
          slug
        </Label>
        <Input
          id="cat-slug"
          value={slug}
          onChange={(e) => setSlugEdited(e.target.value.toLowerCase())}
          maxLength={60}
          className="h-10 rounded-xl font-mono text-[13px]"
        />
      </div>
      {problem ? <p className="text-xs text-[var(--warning-text)]">{problem}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="touch" disabled={problem !== null} onClick={() => void copy(catalogJsonLine(entry))}>
          <Copy aria-hidden />
          JSON
        </Button>
        <Button variant="secondary" size="touch" disabled={problem !== null} onClick={() => void copy(catalogInsertSql(entry))}>
          <Copy aria-hidden />
          SQL
        </Button>
      </div>
      <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
        <li>{t('admin.moderation.step1')}</li>
        <li>{t('admin.moderation.step2')}</li>
        <li>{t('admin.moderation.step3')}</li>
      </ol>
    </section>
  )
}

function ActionsLog() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: actions, isPending, isError } = useAdminActions()
  const [today] = useState(() => new Date())

  const describe = (a: AdminAction) => {
    if (a.action === 'merge_exercise') {
      const slug = typeof a.details.target_slug === 'string' ? a.details.target_slug : ''
      const target = EXERCISE_CATALOG.find((e) => e.slug === slug)
      return t('admin.moderation.logMerge', {
        source: a.targetName ?? '—',
        target: target ? catalogName(target, lang) : slug,
        count: Number(a.details.workout_exercises ?? 0),
      })
    }
    return a.details.allowed
      ? t('admin.moderation.logAllow', { name: a.targetName ?? '—' })
      : t('admin.moderation.logDeny', { name: a.targetName ?? '—' })
  }

  return (
    <section className="mt-2 flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('admin.moderation.log')}</h2>
      {isPending ? (
        <Skeleton className="h-16 rounded-2xl" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
      ) : actions.length === 0 ? (
        <p className="rounded-2xl border bg-card px-4 py-4 text-center text-sm text-muted-foreground">{t('admin.moderation.logEmpty')}</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {actions.map((a) => (
            <li key={a.id} className="px-4 py-2.5 text-sm">
              <p>{describe(a)}</p>
              <p className="text-xs text-muted-foreground">
                {a.adminName || '—'} ·{' '}
                {relativeDay(new Date(a.createdAt), today, lang, { today: t('common.today'), yesterday: t('common.yesterday') })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
