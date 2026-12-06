import { Check, CornerDownRight, Trophy } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { currentLanguage } from '@/i18n'
import { formatKg, parseWeight } from '@/lib/format'
import { cn } from '@/lib/utils'
import { FAILURE_RPE, isToFailure } from '@/lib/failure'
import type { PreviousSet } from '@/lib/templatePrefill'
import type { WorkoutSet } from './api'

type SetPatch = Partial<Pick<WorkoutSet, 'weightKg' | 'reps' | 'isWarmup' | 'rpe' | 'completedAt'>>

interface SetRowProps {
  set: WorkoutSet
  /** "1", "2"… for working sets, "Р"/"W" for warm-ups; drops show an arrow instead. */
  label: string
  /** Shown as a drop of the set above (a set that reads as a drop but has none above isn't). */
  drop?: boolean
  /** Drops continue this set: it stays working, and deleting it deletes them. */
  hasDrops?: boolean
  last: PreviousSet | undefined
  isPr: boolean
  /** The set to do next in a superset round: highlighted, and scrolled to. */
  isNext?: boolean
  readOnly?: boolean
  /** A set of a finished workout being corrected: it stays done (no done toggle). */
  finished?: boolean
  onChange: (patch: SetPatch) => void
  /** Called with the values just saved, so the caller can check records and start rest. */
  onCompleted: (values: { weightKg: number; reps: number }) => void
  onDelete: () => void
  /** Adds a drop at the end of this set's chain; absent for warm-ups. */
  onAddDrop?: () => void
}

/** Input text for a stored weight: "" for 0, decimal comma in Ukrainian. */
function weightText(kg: number, lang: string): string {
  if (!kg) return ''
  const text = String(kg)
  return lang === 'uk' ? text.replace('.', ',') : text
}

export const SET_GRID = 'grid grid-cols-[2rem_minmax(0,1fr)_4.5rem_3.5rem_2.75rem] items-center gap-2'

export function SetRow({
  set,
  label,
  drop = false,
  hasDrops = false,
  last,
  isPr,
  isNext = false,
  readOnly = false,
  finished = false,
  onChange,
  onCompleted,
  onDelete,
  onAddDrop,
}: SetRowProps) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const done = set.completedAt !== null
  const failure = !drop && !set.isWarmup && isToFailure(set)
  const repsRef = useRef<HTMLInputElement>(null)
  // Typed since the last save (the drafts themselves stay after saving).
  const unsaved = useRef(false)

  // What the user typed stays authoritative for this row; untouched fields show the stored value.
  const [weightDraft, setWeightDraft] = useState<string | null>(null)
  const [repsDraft, setRepsDraft] = useState<string | null>(null)
  const weight = weightDraft ?? weightText(set.weightKg, lang)
  const reps = repsDraft ?? (set.reps ? String(set.reps) : '')

  const parsed = () => ({
    weightKg: weight.trim() === '' ? 0 : parseWeight(weight),
    reps: reps.trim() === '' ? 0 : Number.parseInt(reps, 10),
  })

  const commit = (leaving = false) => {
    unsaved.current = false
    const p = parsed()
    const patch: SetPatch = {}
    // Correcting a finished workout, an emptied field is one being retyped: it isn't saved as 0,
    // and goes back once left (0 kg is typed as "0"). A done set keeps some reps.
    const weightOk = p.weightKg !== null && (!finished || weight.trim() !== '')
    const repsOk = Number.isFinite(p.reps) && (!finished || p.reps > 0)
    if (weightOk && p.weightKg !== set.weightKg) patch.weightKg = p.weightKg!
    if (repsOk && p.reps !== set.reps) patch.reps = p.reps
    if (Object.keys(patch).length) onChange(patch)
    if (leaving && finished) {
      if (!weightOk) setWeightDraft(null)
      if (!repsOk) setRepsDraft(null)
    }
  }

  // Save while typing too (after a short pause), not only on blur: a closed tab or a locked phone
  // shouldn't lose a weight that was typed but never left.
  const commitLater = useEffectEvent(() => commit())
  useEffect(() => {
    if (readOnly || (weightDraft === null && repsDraft === null)) return
    const timer = window.setTimeout(commitLater, 1200)
    return () => window.clearTimeout(timer)
  }, [weightDraft, repsDraft, readOnly])

  // Leaving the correction of a finished workout (back gesture) removes the field without a blur:
  // what was typed is saved all the same. Only what differs from the set is sent.
  const commitOnLeave = useEffectEvent(() => {
    if (finished && !readOnly && unsaved.current) commit()
  })
  useEffect(() => () => commitOnLeave(), [])

  const toggleDone = () => {
    if (done) {
      onChange({ completedAt: null })
      return
    }
    const p = parsed()
    if (!Number.isFinite(p.reps) || p.reps <= 0) {
      toast(t('workout.repsRequired'))
      repsRef.current?.focus()
      return
    }
    const weightKg = p.weightKg ?? set.weightKg
    onChange({ weightKg, reps: p.reps, completedAt: new Date().toISOString() })
    onCompleted({ weightKg, reps: p.reps })
  }

  const inputClass = cn(
    'tabular h-11 w-full rounded-lg border-0 text-center text-base font-medium outline-none transition-colors',
    'placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring',
    done ? 'bg-lime-muted text-lime-text dark:text-lime' : 'bg-secondary',
  )

  return (
    <div
      id={`set-${set.id}`}
      className={cn(SET_GRID, 'scroll-mt-20 scroll-mb-40 rounded-xl', isNext && !done && 'bg-primary/10 ring-1 ring-primary/60 dark:bg-primary/5')}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={readOnly}
          aria-label={t('workout.setMenu')}
          className={cn(
            'flex h-11 items-center justify-center rounded-lg text-sm font-medium',
            isPr ? 'text-pr' : set.isWarmup ? 'text-warning-text' : failure ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {isPr ? (
            <Trophy className="size-4" aria-label={t('workout.pr')} />
          ) : drop ? (
            <CornerDownRight className="size-4" aria-label={t('workout.drop')} />
          ) : failure ? (
            <abbr title={t('workout.failure')} className="no-underline">
              {t('workout.failureShort')}
            </abbr>
          ) : (
            label
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {onAddDrop ? (
            <DropdownMenuItem onSelect={onAddDrop}>
              <CornerDownRight />
              {t('workout.addDrop')}
            </DropdownMenuItem>
          ) : null}
          {drop || set.isWarmup ? null : (
            <DropdownMenuItem onSelect={() => onChange({ rpe: failure ? null : FAILURE_RPE })}>
              {failure ? t('workout.unmarkFailure') : t('workout.markFailure')}
            </DropdownMenuItem>
          )}
          {drop || hasDrops ? null : (
            <DropdownMenuItem onSelect={() => onChange(set.isWarmup ? { isWarmup: false } : { isWarmup: true, rpe: null })}>
              {set.isWarmup ? t('workout.markWorking') : t('workout.markWarmup')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            {drop ? t('workout.deleteDrop') : hasDrops ? t('workout.deleteSetWithDrops') : t('workout.deleteSet')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <span className="tabular truncate text-[13px] text-muted-foreground">
        {last ? `${formatKg(last.weightKg, lang)} × ${last.reps}` : '—'}
      </span>

      <input
        inputMode="decimal"
        enterKeyHint="next"
        aria-label={t('workout.kg')}
        value={weight}
        placeholder={last ? weightText(last.weightKg, lang) || '0' : '0'}
        readOnly={readOnly}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          unsaved.current = true
          setWeightDraft(e.target.value)
        }}
        onBlur={() => commit(true)}
        className={inputClass}
      />
      <input
        ref={repsRef}
        inputMode="numeric"
        enterKeyHint="done"
        aria-label={t('workout.reps')}
        value={reps}
        placeholder={last ? String(last.reps) : drop ? t('workout.dropMax') : '0'}
        readOnly={readOnly}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          unsaved.current = true
          setRepsDraft(e.target.value.replace(/\D/g, '').slice(0, 3))
        }}
        onBlur={() => commit(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        className={inputClass}
      />

      {finished ? (
        // Correcting a finished workout: done stays done (delete a set instead), so no toggle.
        <span className="flex size-11 items-center justify-center rounded-full bg-primary/80 text-primary-foreground" aria-hidden>
          <Check className="size-5" />
        </span>
      ) : (
        <button
          type="button"
          onClick={toggleDone}
          disabled={readOnly}
          aria-pressed={done}
          aria-label={done ? t('workout.uncomplete') : t('workout.complete')}
          className={cn(
            'flex size-11 items-center justify-center rounded-full transition-colors',
            done ? 'bg-primary text-primary-foreground' : 'border-2 border-border text-muted-foreground hover:border-ring',
          )}
        >
          <Check className="size-5" aria-hidden />
        </button>
      )}
    </div>
  )
}
