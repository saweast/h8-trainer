import { SearchX } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/authContext'
import { canReopen, recorderOf } from '@/lib/resume'
import { ActiveWorkout } from './ActiveWorkout'
import { finishedHere, useWorkout, WorkoutGoneError } from './api'
import { useReopen } from './useReopen'
import { WorkoutSummary } from './WorkoutSummary'

export function WorkoutPage() {
  const { t } = useTranslation()
  const { workoutId } = useParams()
  const { user } = useAuth()
  const { data: workout, isPending, error } = useWorkout(workoutId)
  const wasActive = useRef(false)
  const { reopen } = useReopen()

  // Finished by the other device or automatically while this screen was open: say so, with a way
  // back in (30 idle minutes are easy to reach between sets or while talking).
  const finished = Boolean(workout?.finishedAt)
  useEffect(() => {
    if (!workout) return
    if (!finished) {
      wasActive.current = true
    } else if (wasActive.current) {
      wasActive.current = false
      if (!finishedHere.has(workout.id)) {
        toast(
          t('workout.finishedElsewhere'),
          canReopen(workout, user?.id, Date.now())
            ? { duration: 10_000, action: { label: t('workout.reopenAction'), onClick: () => reopen(workout.id) } }
            : undefined,
        )
      }
    }
    // Runs on every render (`reopen` is new each time); the toast still fires once per finish.
  }, [finished, workout, t, user, reopen])

  if (isPending) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-20">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    )
  }
  // A failed live sync keeps the last good copy on screen; only a missing workout ends it.
  if (!workout || error instanceof WorkoutGoneError) {
    return (
      <div className="mx-auto max-w-md px-4 pt-20">
        <EmptyState icon={SearchX} title={t('workout.notFound')}>
          <Button asChild variant="secondary" size="touch">
            <Link to="/">{t('workout.home')}</Link>
          </Button>
        </EmptyState>
      </div>
    )
  }
  // My split session in progress: it is run from the group screen, with every client together.
  if (workout.groupId && !workout.finishedAt && user && recorderOf(workout) === user.id) {
    return <Navigate to={`/group/${workout.groupId}`} replace />
  }
  return workout.finishedAt ? <WorkoutSummary workout={workout} /> : <ActiveWorkout workout={workout} />
}
