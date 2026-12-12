import { isStaging } from '@/lib/appEnv'

/**
 * Marks every screen of the test site, full-screen editors included, so nobody mistakes it for the
 * real app. Lets taps through. Not translated: only the team sees it.
 */
export function StagingBadge() {
  if (!isStaging) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center pt-safe">
      <span className="rounded-b-md bg-warning px-2 text-[8px] leading-3 font-semibold tracking-widest text-black">STAGING</span>
    </div>
  )
}
