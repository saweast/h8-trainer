import { formatClock } from '@/lib/time'
import { useNow } from './useNow'

/** Time since `since`, without `pausedS`: the break of a workout that was finished and continued. */
export function ElapsedClock({ since, pausedS = 0, className }: { since: string; pausedS?: number; className?: string }) {
  const now = useNow(1000)
  return <span className={className}>{formatClock((now - new Date(since).getTime()) / 1000 - pausedS)}</span>
}
