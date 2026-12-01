import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PAUSE_REASONS, defaultPause, pauseBounds, pauseError, type PauseReason } from '@/lib/streak'
import { useStartPause } from './api'

interface PauseDrawerProps {
  athleteId: string | undefined
  /** Today in the athlete's time zone (yyyy-MM-dd), from the server. */
  today: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function PauseDrawer({ athleteId, today, open, onOpenChange }: PauseDrawerProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
        {open ? <PauseForm athleteId={athleteId} today={today} onDone={() => onOpenChange(false)} /> : null}
      </DrawerContent>
    </Drawer>
  )
}

function PauseForm({ athleteId, today, onDone }: { athleteId: string | undefined; today: string; onDone: () => void }) {
  const { t } = useTranslation()
  const start = useStartPause(athleteId)
  const [reason, setReason] = useState<PauseReason>('injury')
  const [{ startsOn, endsOn }, setDates] = useState(() => defaultPause(today))
  const bounds = pauseBounds(today, startsOn)
  const invalid = pauseError(startsOn, endsOn, today)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (invalid) return
    start.mutate(
      { startsOn, endsOn, reason },
      {
        onSuccess: () => {
          toast.success(t('streak.started'))
          onDone()
        },
        onError: (err) => toast.error(t(/overlaps/.test(err.message) ? 'streak.overlap' : 'streak.saveError')),
      },
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col overflow-y-auto">
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{t('streak.pauseTitle')}</DrawerTitle>
        <DrawerDescription>{t('streak.pauseHint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t('streak.reason')}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('streak.reason')}>
            {PAUSE_REASONS.map((r) => (
              <Chip key={r} active={reason === r} onClick={() => setReason(r)}>
                {t(`streak.reasons.${r}`)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pause-from">{t('streak.from')}</Label>
            <Input
              id="pause-from"
              type="date"
              value={startsOn}
              min={bounds.minStart}
              max={bounds.maxStart}
              onChange={(e) => setDates((d) => ({ ...d, startsOn: e.target.value }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pause-to">{t('streak.to')}</Label>
            <Input
              id="pause-to"
              type="date"
              value={endsOn}
              min={bounds.minEnd}
              max={bounds.maxEnd}
              onChange={(e) => setDates((d) => ({ ...d, endsOn: e.target.value }))}
              aria-invalid={invalid !== null}
            />
          </div>
        </div>
        {invalid ? <p className="text-xs text-[var(--danger-text)]">{t('streak.range')}</p> : null}
      </div>
      <div className="px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <Button type="submit" size="xl" className="w-full" disabled={invalid !== null || start.isPending}>
          {t('streak.startPause')}
        </Button>
      </div>
    </form>
  )
}
