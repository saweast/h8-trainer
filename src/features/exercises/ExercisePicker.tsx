import { ArrowLeft, Layers, Plus, Search, X } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/common/Chip'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { MUSCLE_GROUPS, exerciseName, namesMatch, type MuscleGroup } from '@/data/exercises'
import { useMode } from '@/features/mode/modeContext'
import { NoteIcon, NoteTarget } from '@/features/notes/ClientNotes'
import { noteFlag, useClientNotes } from '@/features/notes/api'
import { currentLanguage, LANGUAGES } from '@/i18n'
import { favoritesFirst } from '@/lib/favorites'
import { cn } from '@/lib/utils'
import { useExercises, useFavoriteExercises, type Exercise } from './api'
import { FavoriteButton } from './FavoriteButton'
import { ExerciseHintButton } from './guide/ExerciseHintButton'
import { ExerciseThumb } from './guide/ExerciseThumb'
import { CreateExerciseForm } from './CreateExerciseForm'

interface ExercisePickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (exercise: Exercise) => void
  athleteId?: string
  /** Several exercises at once, for a superset: numbered in the order tapped. */
  multiple?: boolean
  onPickMany?: (exercises: Exercise[]) => void
  /** Only the shared catalog: no custom exercises and no "create" (e.g. for leaderboards). */
  catalogOnly?: boolean
}

/** A superset needs at least this many exercises. */
const MIN_MANY = 2

export function ExercisePicker({
  open,
  onOpenChange,
  onPick,
  athleteId,
  multiple = false,
  onPickMany,
  catalogOnly = false,
}: ExercisePickerProps) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: exercises, isPending } = useExercises()
  const { data: favorites } = useFavoriteExercises()
  const { isTrainer } = useMode()
  // the trainer's notes about this client (none for anyone else, RLS decides)
  const { data: notes } = useClientNotes(athleteId, isTrainer && open)
  const restrictions = (notes ?? []).filter((n) => n.kind !== 'note').sort((a, b) => Number(a.kind === 'prefer') - Number(b.kind === 'prefer'))
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null)
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Exercise[]>([])
  const deferredQuery = useDeferredValue(query)

  const list = useMemo(() => {
    const items = (exercises ?? []).filter(
      (e) =>
        (!catalogOnly || e.slug !== null) &&
        (!muscle || e.muscle === muscle) &&
        namesMatch(LANGUAGES.map((l) => exerciseName(e, l)), deferredQuery),
    )
    return favoritesFirst(
      items,
      (e) => favorites?.has(e.id) ?? false,
      (a, b) => exerciseName(a, lang).localeCompare(exerciseName(b, lang), lang),
    )
  }, [exercises, favorites, muscle, deferredQuery, lang, catalogOnly])

  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setCreating(false)
      setQuery('')
      setMuscle(null)
      setSelected([])
    }
  }

  const pick = (exercise: Exercise) => {
    if (multiple) {
      setSelected((list) => (list.some((e) => e.id === exercise.id) ? list.filter((e) => e.id !== exercise.id) : [...list, exercise]))
      setCreating(false)
      return
    }
    onPick(exercise)
    close(false)
  }

  const confirmMany = () => {
    if (selected.length < MIN_MANY) return
    onPickMany?.(selected)
    close(false)
  }

  return (
    <Drawer open={open} onOpenChange={close}>
      {/* While typing a search the list takes the whole screen above the keyboard: everything but
          the search field and the chips steps aside (group-data-[keyboard]). */}
      <DrawerContent className="mx-auto h-[88dvh] max-w-md" keyboardFill={!creating}>
        <DrawerHeader
          className={cn(
            'flex-row items-center gap-2 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left',
            !creating && 'group-data-[keyboard]/drawer-content:hidden',
          )}
        >
          {creating ? (
            <Button variant="ghost" size="icon-touch" onClick={() => setCreating(false)} aria-label={t('common.back')}>
              <ArrowLeft />
            </Button>
          ) : null}
          <div>
            <DrawerTitle className="font-heading text-lg">
              {creating ? t('exerciseForm.title') : multiple ? t('superset.pickerTitle') : t('picker.title')}
            </DrawerTitle>
            <DrawerDescription>
              {creating ? t('exerciseForm.description') : multiple ? t('superset.pickerDescription') : t('picker.description')}
            </DrawerDescription>
          </div>
        </DrawerHeader>

        {creating ? (
          <div className="overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <CreateExerciseForm initialName={query.trim()} athleteId={athleteId} onCreated={pick} />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 px-4 group-data-[keyboard]/drawer-content:pt-3">
              {restrictions.length ? (
                <ul
                  aria-label={t('notes.title')}
                  className="flex max-h-28 flex-col gap-1.5 overflow-y-auto rounded-xl bg-secondary/60 px-3 py-2 group-data-[keyboard]/drawer-content:hidden"
                >
                  {restrictions.map((n) => (
                    <li key={n.id} className="flex items-start gap-2 text-xs">
                      <NoteIcon kind={n.kind} className="mt-px size-3.5" />
                      <span className="min-w-0 flex-1">
                        <NoteTarget note={n} />
                        {n.body ? <span className="line-clamp-2 text-muted-foreground">{n.body}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('exercises.search')}
                  aria-label={t('exercises.search')}
                  className="h-11 rounded-xl pl-10"
                />
              </div>
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                <Chip active={muscle === null} onClick={() => setMuscle(null)}>
                  {t('common.all')}
                </Chip>
                {MUSCLE_GROUPS.map((m) => (
                  <Chip key={m} active={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>
                    {t(`muscle.${m}`)}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="mt-2 flex-1 overflow-y-auto px-4">
              {isPending ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-14 rounded-xl" />
                  ))}
                </div>
              ) : (
                <ul className="divide-y">
                  {list.map((e) => {
                    const flag = restrictions.length ? noteFlag(restrictions, e) : null
                    const order = multiple ? selected.findIndex((s) => s.id === e.id) + 1 : 0
                    return (
                    <li key={e.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => pick(e)}
                        aria-pressed={multiple ? order > 0 : undefined}
                        className={cn(
                          'flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 text-left transition-colors hover:bg-secondary/50',
                          order > 0 && 'bg-primary/10',
                        )}
                      >
                        <ExerciseThumb slug={e.slug} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{exerciseName(e, lang)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t(`equipment.${e.equipment}`)} · {t(`muscle.${e.muscle}`)}
                          </span>
                        </span>
                        {flag ? (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[11px] font-medium',
                              flag.kind === 'avoid' ? 'bg-danger-muted text-danger-text' : 'bg-lime-muted text-lime-text',
                            )}
                          >
                            {t(`notes.kind.${flag.kind}`)}
                          </span>
                        ) : null}
                        {e.ownerId ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                            {t('picker.custom')}
                          </span>
                        ) : null}
                        {order > 0 ? (
                          <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                            {order}
                          </span>
                        ) : (
                          <Plus className="size-4 text-muted-foreground" aria-hidden />
                        )}
                      </button>
                      <FavoriteButton exerciseId={e.id} name={exerciseName(e, lang)} favorite={favorites?.has(e.id) ?? false} />
                      <ExerciseHintButton exercise={e} className="-mr-2" />
                    </li>
                    )
                  })}
                </ul>
              )}
              {!isPending && list.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-6">
                  <p className="text-center text-sm text-muted-foreground">{t('exercises.noResults')}</p>
                  {/* the footer with the same button is hidden while the keyboard is open */}
                  {!catalogOnly && query.trim() ? (
                    <Button variant="secondary" size="touch" className="hidden group-data-[keyboard]/drawer-content:inline-flex" onClick={() => setCreating(true)}>
                      <Plus aria-hidden />
                      {t('exercises.createNamed', { name: query.trim() })}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {multiple ? (
              <div className="border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] group-data-[keyboard]/drawer-content:hidden">
                {selected.length ? (
                  <ol aria-label={t('superset.title')} className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
                    {selected.map((e, i) => (
                      <li key={e.id} className="shrink-0">
                        <button
                          type="button"
                          onClick={() => pick(e)}
                          aria-label={`${t('common.remove')}: ${exerciseName(e, lang)}`}
                          className="flex h-8 max-w-48 items-center gap-1.5 rounded-full bg-secondary pr-2 pl-1 text-xs font-medium"
                        >
                          <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                            {i + 1}
                          </span>
                          <span className="truncate">{exerciseName(e, lang)}</span>
                          <X className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <div className="flex gap-2">
                  <Button variant="secondary" size="touch" onClick={() => setCreating(true)}>
                    <Plus aria-hidden />
                    {t('superset.newExercise')}
                  </Button>
                  <Button size="touch" className="flex-1" disabled={selected.length < MIN_MANY} onClick={confirmMany}>
                    <Layers aria-hidden />
                    {selected.length < MIN_MANY ? t('superset.pickTwo') : t('superset.create', { count: selected.length })}
                  </Button>
                </div>
              </div>
            ) : catalogOnly ? (
              <div className="pb-[calc(0.75rem+env(safe-area-inset-bottom))] group-data-[keyboard]/drawer-content:hidden" />
            ) : (
              <div className="border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] group-data-[keyboard]/drawer-content:hidden">
                <Button variant="secondary" size="touch" className="w-full" onClick={() => setCreating(true)}>
                  <Plus aria-hidden />
                  {query.trim() ? t('exercises.createNamed', { name: query.trim() }) : t('exercises.create')}
                </Button>
              </div>
            )}
          </>
        )}
      </DrawerContent>
    </Drawer>
  )
}
