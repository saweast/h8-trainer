import { ListRestart, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { exerciseName } from '@/data/exercises'
import { useExerciseMap } from '@/features/exercises/api'
import { currentLanguage } from '@/i18n'
import { missingPlanned } from '@/lib/resume'
import { usePlannedExercises, useRestorePlanned, type Workout } from './api'

const dismissKey = (workoutId: string) => `h8:restore-planned-dismissed:${workoutId}`

function wasDismissed(workoutId: string): boolean {
  try {
    return sessionStorage.getItem(dismissKey(workoutId)) === '1'
  } catch {
    return false
  }
}

function rememberDismissed(workoutId: string) {
  try {
    sessionStorage.setItem(dismissKey(workoutId), '1')
  } catch {
    // Private mode and the like: the offer just comes back after a reload.
  }
}

/**
 * After "Continue": offers back the template's (plan day's) exercises that the workout no longer
 * has — not done, so dropped at the finish. Nothing is added without a tap.
 * `workout`: the one continued (in a split session, any client's part); `workouts`: every workout
 * that gets them back (the one, or all clients' parts).
 */
export function RestorePlanned({ workout, workouts }: { workout: Workout; workouts: Workout[] }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { map: exercises } = useExerciseMap()
  const continued = Boolean(workout.resumedBy) && !workout.finishedAt
  const { data: planned } = usePlannedExercises(workout.id, continued)
  const restore = useRestorePlanned()
  const [dismissed, setDismissed] = useState(() => wasDismissed(workout.id))

  const missing = missingPlanned(planned ?? [], workouts)
  if (!continued || dismissed || missing.length === 0) return null

  const names = missing.map((id) => {
    const exercise = exercises.get(id)
    return exercise ? exerciseName(exercise, lang) : '…'
  })

  const bringBack = () => {
    if (restore.isPending) return
    if (!navigator.onLine) {
      toast.error(t('workout.restorePlannedOffline'))
      return
    }
    restore.mutate(
      { workoutId: workout.id, workoutIds: workouts.map((w) => w.id) },
      {
        onSuccess: (added) => (added > 0 ? toast.success(t('workout.restoredPlanned')) : toast(t('workout.restoredNothing'))),
        onError: () => toast.error(t('workout.restorePlannedError')),
      },
    )
  }

  const dismiss = () => {
    rememberDismissed(workout.id)
    setDismissed(true)
  }

  return (
    <section className="rounded-2xl border bg-card p-3" aria-label={t('workout.restorePlannedLabel')}>
      <div className="flex items-start gap-2">
        <ListRestart className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {workout.templateId ? t('workout.restorePlannedTemplate') : t('workout.restorePlannedPlan')}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('workout.restorePlannedBody', { names: names.join(', ') })}</p>
        </div>
        <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1" aria-label={t('workout.restorePlannedDismiss')} onClick={dismiss}>
          <X />
        </Button>
      </div>
      <Button size="touch" className="mt-2 w-full" disabled={restore.isPending} onClick={bringBack}>
        {t('workout.restorePlannedAction')}
      </Button>
    </section>
  )
}
