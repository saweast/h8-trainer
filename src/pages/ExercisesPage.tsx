import { ChevronRight, Plus, Search } from 'lucide-react'
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { EXERCISE_CATALOG, MUSCLE_GROUPS, exerciseName, namesMatch, type Equipment, type MuscleGroup } from '@/data/exercises'
import { useMyAthleteId } from '@/features/athlete/useMyAthlete'
import { useExercises, useFavoriteExercises } from '@/features/exercises/api'
import { FavoriteButton } from '@/features/exercises/FavoriteButton'
import { ExerciseThumb } from '@/features/exercises/guide/ExerciseThumb'
import { CreateExerciseForm } from '@/features/exercises/CreateExerciseForm'
import { currentLanguage, LANGUAGES } from '@/i18n'
import { favoritesFirst } from '@/lib/favorites'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useKeyboardViewport } from '@/lib/useKeyboardViewport'
import { cn } from '@/lib/utils'

interface Row {
  key: string
  slug: string | null
  name: string
  muscle: MuscleGroup
  equipment: Equipment
  custom: boolean
  favorite: boolean
}

const DEMO_ROWS: Row[] = EXERCISE_CATALOG.map((e) => ({
  key: e.slug,
  slug: e.slug,
  name: e.en,
  muscle: e.muscle,
  equipment: e.equipment,
  custom: false,
  favorite: false,
}))

export function ExercisesPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: exercises, isPending } = useExercises()
  const { data: favorites } = useFavoriteExercises()
  const { data: athleteId } = useMyAthleteId()
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null)
  const [creating, setCreating] = useState(false)
  const deferredQuery = useDeferredValue(query)
  const searchRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)

  // While the keyboard is open for the search, the field, the chips and the results take over the
  // part of the screen the keyboard leaves, so more results fit; they scroll in there. Only the
  // keyboard closing puts them back: that comes after a tap on a result has landed, while the
  // field's blur comes in the middle of the tap.
  const keyboard = useKeyboardViewport()
  const keyboardOpen = keyboard !== null
  const [lifted, setLifted] = useState(false)
  useEffect(() => {
    setLifted(keyboardOpen && document.activeElement === searchRef.current)
  }, [keyboardOpen])
  const searching = lifted && keyboard !== null
  const resultsScroll = useRef(0)
  const wasSearching = useRef(false)
  useLayoutEffect(() => {
    const area = areaRef.current
    if (searching) {
      wasSearching.current = true
      resultsScroll.current = 0
      return
    }
    if (!wasSearching.current || !area) return
    wasSearching.current = false
    // back in the page: keep the results that were on screen, under the app header
    const margin = parseFloat(getComputedStyle(area).scrollMarginTop) || 0
    window.scrollTo({ top: window.scrollY + area.getBoundingClientRect().top - margin + resultsScroll.current })
  }, [searching])
  // a new search starts at the top of its results (a no-op when the page itself scrolls)
  const search = (next: string) => {
    setQuery(next)
    if (areaRef.current) areaRef.current.scrollTop = 0
  }
  const filter = (next: MuscleGroup | null) => {
    setMuscle(next)
    if (areaRef.current) areaRef.current.scrollTop = 0
  }

  const all = useMemo<Row[]>(
    () =>
      isSupabaseConfigured
        ? (exercises ?? []).map((e) => ({
            key: e.id,
            slug: e.slug,
            name: e.name,
            muscle: e.muscle,
            equipment: e.equipment,
            custom: e.ownerId !== null,
            favorite: favorites?.has(e.id) ?? false,
          }))
        : DEMO_ROWS,
    [exercises, favorites],
  )
  const groups = useMemo(() => MUSCLE_GROUPS.filter((m) => all.some((e) => e.muscle === m)), [all])
  const rows = useMemo(
    () =>
      favoritesFirst(
        all.filter(
          (e) => (!muscle || e.muscle === muscle) && namesMatch(LANGUAGES.map((l) => exerciseName(e, l)), deferredQuery),
        ),
        (e) => e.favorite,
        (a, b) => exerciseName(a, lang).localeCompare(exerciseName(b, lang), lang),
      ),
    [all, muscle, deferredQuery, lang],
  )

  const create = () => {
    if (!isSupabaseConfigured) {
      toast(t('common.needsDatabase'))
      return
    }
    setCreating(true)
  }

  const loading = isSupabaseConfigured && isPending

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={t('exercises.title')}
        subtitle={loading ? undefined : t('exercises.count', { count: rows.length })}
        action={
          <Button variant="secondary" size="icon-touch" onClick={create} aria-label={t('exercises.create')}>
            <Plus />
          </Button>
        }
      />
      <div
        ref={areaRef}
        style={searching ? { top: keyboard.top, height: keyboard.height } : undefined}
        onScroll={searching ? (e) => (resultsScroll.current = e.currentTarget.scrollTop) : undefined}
        className={cn(
          'flex scroll-mt-[calc(3.5rem+env(safe-area-inset-top))] flex-col gap-3',
          searching && 'fixed inset-x-0 z-40 mx-auto max-w-md overflow-y-auto overscroll-contain bg-background px-4 pb-4',
        )}
      >
        <div className={cn('flex flex-col gap-3', searching && 'sticky top-0 z-10 -mx-4 bg-background px-4 pt-3 pb-1')}>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder={t('exercises.search')}
              aria-label={t('exercises.search')}
              className="h-11 rounded-xl pl-10"
            />
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            <Chip active={muscle === null} onClick={() => filter(null)}>
              {t('common.all')}
            </Chip>
            {groups.map((m) => (
              <Chip key={m} active={muscle === m} onClick={() => filter(muscle === m ? null : m)}>
                {t(`muscle.${m}`)}
              </Chip>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Search} title={t('exercises.noResults')}>
            {query.trim() ? (
              <Button variant="secondary" size="touch" onClick={create}>
                <Plus aria-hidden />
                {t('exercises.createNamed', { name: query.trim() })}
              </Button>
            ) : null}
          </EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card">
            {rows.map((e) => (
              <li key={e.key}>
                <ExerciseRow row={e} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Drawer open={creating} onOpenChange={setCreating}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
            <DrawerTitle className="font-heading text-lg">{t('exerciseForm.title')}</DrawerTitle>
            <DrawerDescription>{t('exerciseForm.description')}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <CreateExerciseForm
              initialName={query.trim()}
              athleteId={athleteId}
              onCreated={() => {
                setCreating(false)
                setQuery('')
              }}
            />
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function ExerciseRow({ row }: { row: Row }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const content = (
    <>
      <ExerciseThumb slug={row.slug} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{exerciseName(row, lang)}</p>
        <p className="text-xs text-muted-foreground">
          {t(`equipment.${row.equipment}`)} · {t(`muscle.${row.muscle}`)}
        </p>
      </div>
      {row.custom ? (
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{t('picker.custom')}</span>
      ) : null}
      {/* room for the star, which sits on top: a button can't live inside the link */}
      <span className="size-11 shrink-0" aria-hidden />
    </>
  )
  const star = (
    <FavoriteButton
      exerciseId={row.key}
      name={exerciseName(row, lang)}
      favorite={row.favorite}
      className={cn('absolute top-1/2 -translate-y-1/2', isSupabaseConfigured ? 'right-10' : 'right-3')}
    />
  )
  // Demo rows have no database id, so there is no detail page to open.
  if (!isSupabaseConfigured) {
    return (
      <div className="relative">
        <div className="flex min-h-14 items-center gap-3 px-3 py-2">{content}</div>
        {star}
      </div>
    )
  }
  return (
    <div className="relative">
      <Link to={`/exercises/${row.key}`} className="flex min-h-14 items-center gap-3 px-3 py-2 transition-colors hover:bg-secondary/50">
        {content}
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </Link>
      {star}
    </div>
  )
}
