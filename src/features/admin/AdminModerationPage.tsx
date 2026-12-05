import { Copy, Dumbbell } from 'lucide-react'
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
import { EXERCISE_CATALOG, type CatalogExercise } from '@/data/exercises'
import { currentLanguage, type Language } from '@/i18n'
import {
  catalogInsertSql,
  catalogJsonLine,
  catalogMatches,
  duplicateGroups,
  SLUG_PATTERN,
  slugify,
  type CatalogMatch,
} from '@/lib/exerciseMatch'
import { useAdminCustomExercises, type AdminCustomExercise } from './api'
import { BackHeader } from './BackHeader'

type Filter = 'all' | 'catalog' | 'duplicates'

const catalogSlugs = new Set(EXERCISE_CATALOG.map((e) => e.slug))
const catalogName = (e: CatalogExercise, lang: Language) => e[lang]

/** Custom exercises, read-only: catalog look-alikes, duplicates, and a ready catalog entry for new ones. */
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

      <Drawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          {open ? <ExerciseDrawer key={open.id} exercise={open} matches={matches.get(open.id) ?? []} /> : null}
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

function ExerciseDrawer({ exercise: c, matches }: { exercise: AdminCustomExercise; matches: CatalogMatch[] }) {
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
        <SimilarSection matches={matches} />
        <NewCatalogSection exercise={c} />
      </div>
    </>
  )
}

/** Catalog exercises this one looks like — for reference only; nothing here changes users' data. */
function SimilarSection({ matches }: { matches: CatalogMatch[] }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t('admin.moderation.similarTitle')}</h3>
      {matches.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('admin.moderation.noSuggestions')}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {matches.map((m) => (
            <li key={m.exercise.slug} className="flex items-baseline gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{catalogName(m.exercise, lang)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {t(`muscle.${m.exercise.muscle}`)} · {t(`equipment.${m.exercise.equipment}`)}
                </span>
              </span>
              <span className="tabular shrink-0 text-xs text-muted-foreground">
                {t('admin.moderation.similarity', { pct: Math.round(m.score * 100) })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function NewCatalogSection({ exercise: c }: { exercise: AdminCustomExercise }) {
  const { t } = useTranslation()
  const [uk, setUk] = useState(c.name.trim())
  const [en, setEn] = useState('')
  const [ru, setRu] = useState('')
  const [slugEdited, setSlugEdited] = useState<string | null>(null)
  const slug = slugEdited ?? slugify(en || uk)

  const entry: CatalogExercise = { slug, muscle: c.muscleGroup, equipment: c.equipment, uk: uk.trim(), en: en.trim(), ru: ru.trim() }
  const problem = !entry.uk
    ? t('admin.moderation.needUk')
    : !entry.en
      ? t('admin.moderation.needEn')
      : !entry.ru
        ? t('admin.moderation.needRu')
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
        <Label htmlFor="cat-ru" className="text-xs">
          {t('admin.moderation.nameRu')}
        </Label>
        <Input id="cat-ru" value={ru} onChange={(e) => setRu(e.target.value)} maxLength={80} className="h-10 rounded-xl" />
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
      </ol>
    </section>
  )
}
