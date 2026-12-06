import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { reopenErrorKind } from '@/lib/resume'
import { useReopenWorkout } from './api'

/**
 * Continue a finished workout, with the messages around it. The screens switch by themselves: the
 * cached workout is in progress again, so its page shows it as going.
 */
export function useReopen() {
  const { t } = useTranslation()
  const mutation = useReopenWorkout({
    onSuccess: () => {
      window.scrollTo({ top: 0 })
      toast.success(t('workout.reopened'))
    },
    onError: (error) => {
      const kind = reopenErrorKind(error)
      toast.error(
        kind === 'busy'
          ? t('workout.reopenBusy')
          : kind === 'tooLate'
            ? t('workout.reopenTooLate')
            : kind === 'forbidden'
              ? t('workout.reopenForbidden')
              : t('workout.reopenError'),
      )
    },
  })

  const reopen = (workoutId: string) => {
    if (mutation.isPending) return
    if (!navigator.onLine) {
      toast.error(t('workout.reopenOffline'))
      return
    }
    mutation.mutate(workoutId)
  }

  return { reopen, isPending: mutation.isPending }
}
