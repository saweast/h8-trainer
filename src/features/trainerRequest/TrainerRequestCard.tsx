import { format } from 'date-fns'
import { Clock, Lock, Send, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import { isSupabaseConfigured } from '@/lib/supabase'
import { trainerRequestState } from '@/lib/trainerRequest'
import { useCancelTrainerRequest, useMyTrainerRequest, useRequestTrainer } from './api'

const MESSAGE_MAX = 500

/** "I'm a trainer" for someone without the permission yet: ask the admin, wait, see the answer. */
export function TrainerRequestCard({ userId }: { userId: string | undefined }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: latest, isPending } = useMyTrainerRequest(userId)
  const cancel = useCancelTrainerRequest(userId)
  const [asking, setAsking] = useState(false)
  const [now] = useState(() => Date.now())
  const date = (iso: string | Date) => format(new Date(iso), 'd MMMM', { locale: dateLocale(lang) })

  if (!isSupabaseConfigured) return null
  if (isPending) return <Skeleton className="h-24 rounded-2xl" />
  const state = trainerRequestState(latest ?? null, now)

  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-start gap-3">
        {state.kind === 'pending' ? (
          <Clock className="mt-0.5 size-4 shrink-0 text-[var(--warning-text)]" aria-hidden />
        ) : state.kind === 'declined' ? (
          <XCircle className="mt-0.5 size-4 shrink-0 text-[var(--danger-text)]" aria-hidden />
        ) : (
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{t('profile.trainerMode')}</p>
          {state.kind === 'pending' && latest ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{t('trainerRequest.pending', { date: date(latest.createdAt) })}</p>
          ) : state.kind === 'declined' && latest ? (
            <>
              <p className="mt-0.5 text-xs text-[var(--danger-text)]">{t('trainerRequest.declined', { reason: latest.declineReason ?? '' })}</p>
              {state.retryAt ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{t('trainerRequest.retryFrom', { date: date(state.retryAt) })}</p>
              ) : null}
            </>
          ) : (
            <p className="mt-0.5 text-xs text-muted-foreground">{t('profile.trainerLocked')}</p>
          )}
        </div>
      </div>

      {state.kind === 'pending' ? (
        <Button
          variant="secondary"
          size="touch"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate(undefined, { onError: () => toast.error(t('trainerRequest.error')) })}
        >
          {t('trainerRequest.cancel')}
        </Button>
      ) : state.kind === 'declined' && state.retryAt ? null : (
        <Button variant="secondary" size="touch" onClick={() => setAsking(true)}>
          <Send aria-hidden />
          {state.kind === 'declined' ? t('trainerRequest.askAgain') : t('trainerRequest.ask')}
        </Button>
      )}

      <Drawer open={asking} onOpenChange={setAsking}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          {asking ? <AskSheet userId={userId} onDone={() => setAsking(false)} /> : null}
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function AskSheet({ userId, onDone }: { userId: string | undefined; onDone: () => void }) {
  const { t } = useTranslation()
  const request = useRequestTrainer(userId)
  const [message, setMessage] = useState('')
  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{t('trainerRequest.title')}</DrawerTitle>
        <DrawerDescription>{t('trainerRequest.hint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <label className="flex flex-col gap-1.5 text-sm">
          <span>{t('trainerRequest.about')}</span>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
            rows={4}
            placeholder={t('trainerRequest.aboutPlaceholder')}
            className="rounded-xl"
          />
          <span className="tabular self-end text-xs text-muted-foreground">
            {message.length}/{MESSAGE_MAX}
          </span>
        </label>
        <Button
          size="touch"
          disabled={request.isPending}
          onClick={() =>
            request.mutate(message.trim(), {
              onSuccess: () => {
                toast.success(t('trainerRequest.sent'))
                onDone()
              },
              onError: () => toast.error(t('trainerRequest.error')),
            })
          }
        >
          <Send aria-hidden />
          {t('trainerRequest.send')}
        </Button>
      </div>
    </>
  )
}

/** Shown above the "I'm a trainer" switch right after the admin approved the request. */
export function TrainerApprovedHint({ userId, isTrainer }: { userId: string | undefined; isTrainer: boolean }) {
  const { t } = useTranslation()
  const { data: latest } = useMyTrainerRequest(userId, !isTrainer)
  if (isTrainer || latest?.status !== 'approved') return null
  return (
    <p className="rounded-xl bg-[var(--lime-muted)] px-3 py-2 text-xs text-[var(--lime-text)]">{t('trainerRequest.approved')}</p>
  )
}
