import { format } from 'date-fns'
import { Check, Inbox, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/common/EmptyState'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useAdminTrainerRequests, useDecideTrainerRequest, type AdminTrainerRequest } from './api'
import { BackHeader } from './BackHeader'

const REASON_MAX = 300

/** Requests to become a trainer: approve or decline (with a reason) the pending ones; see the history. */
export function AdminTrainerRequestsPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'pending' | 'history'>('pending')
  const { data, isPending, isError } = useAdminTrainerRequests(tab === 'history')
  const [declining, setDeclining] = useState<AdminTrainerRequest | null>(null)

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.requests.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.requests.subtitle')}</p>
        </div>
      </BackHeader>

      <SegmentedControl
        value={tab}
        onChange={setTab}
        ariaLabel={t('admin.requests.title')}
        options={[
          { value: 'pending', label: t('admin.requests.tabPending') },
          { value: 'history', label: t('admin.requests.tabHistory') },
        ]}
      />

      {isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState icon={Inbox} title={t('admin.loadError')} />
      ) : data.length === 0 ? (
        <EmptyState icon={Inbox} title={tab === 'pending' ? t('admin.requests.emptyPending') : t('admin.requests.emptyHistory')} />
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((r) => (
            <RequestCard key={r.id} request={r} onDecline={() => setDeclining(r)} />
          ))}
        </ul>
      )}

      <Drawer open={declining !== null} onOpenChange={(open) => !open && setDeclining(null)}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          {declining ? <DeclineSheet request={declining} onDone={() => setDeclining(null)} /> : null}
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function RequestCard({ request: r, onDecline }: { request: AdminTrainerRequest; onDecline: () => void }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const decide = useDecideTrainerRequest()
  const date = (iso: string) => format(new Date(iso), 'd MMM yyyy', { locale: dateLocale(lang) })

  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <Link to={`/admin/users/${r.userId}`} className="flex items-center gap-3 hover:underline">
        <UserAvatar name={r.displayName} src={r.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{r.displayName || '—'}</p>
          <p className="truncate text-xs text-muted-foreground">
            {t('admin.user.registered', { date: date(r.registeredAt) })} · {t('admin.workoutsCount', { count: r.workoutsCount })}
          </p>
        </div>
      </Link>

      {r.message ? (
        <p className="rounded-xl bg-secondary/60 px-3 py-2 text-sm whitespace-pre-wrap">{r.message}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{t('admin.requests.noMessage')}</p>
      )}

      <p className="text-xs text-muted-foreground">{t('admin.requests.sentOn', { date: date(r.createdAt) })}</p>

      {r.status === 'pending' ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="touch" onClick={onDecline} disabled={decide.isPending}>
            <X aria-hidden />
            {t('admin.requests.decline')}
          </Button>
          <Button
            size="touch"
            disabled={decide.isPending}
            onClick={() =>
              decide.mutate(
                { id: r.id, approve: true },
                {
                  onSuccess: () => toast.success(t('admin.requests.approved', { name: r.displayName })),
                  onError: () => toast.error(t('admin.account.error')),
                },
              )
            }
          >
            <Check aria-hidden />
            {t('admin.requests.approve')}
          </Button>
        </div>
      ) : (
        <p
          className={cn(
            'rounded-xl px-3 py-2 text-xs',
            r.status === 'approved' && 'bg-[var(--lime-muted)] text-[var(--lime-text)]',
            r.status === 'declined' && 'bg-[var(--danger-muted)] text-[var(--danger-text)]',
            r.status === 'cancelled' && 'bg-secondary text-muted-foreground',
          )}
        >
          {t(`admin.requests.status_${r.status}`, {
            date: r.decidedAt ? date(r.decidedAt) : '',
            by: r.decidedByName ?? '—',
            reason: r.declineReason ?? '',
          })}
        </p>
      )}
    </li>
  )
}

function DeclineSheet({ request, onDone }: { request: AdminTrainerRequest; onDone: () => void }) {
  const { t } = useTranslation()
  const decide = useDecideTrainerRequest()
  const [reason, setReason] = useState('')
  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{t('admin.requests.declineTitle', { name: request.displayName })}</DrawerTitle>
        <DrawerDescription>{t('admin.requests.declineHint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <label className="flex flex-col gap-1.5 text-sm">
          <span>{t('admin.account.reason')}</span>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
            rows={3}
            placeholder={t('admin.requests.reasonPlaceholder')}
            className="rounded-xl"
          />
          <span className="tabular self-end text-xs text-muted-foreground">
            {reason.length}/{REASON_MAX}
          </span>
        </label>
        <Button
          variant="destructive"
          size="touch"
          disabled={!reason.trim() || decide.isPending}
          onClick={() =>
            decide.mutate(
              { id: request.id, approve: false, reason: reason.trim() },
              {
                onSuccess: () => {
                  toast.success(t('admin.requests.declined'))
                  onDone()
                },
                onError: () => toast.error(t('admin.account.error')),
              },
            )
          }
        >
          <X aria-hidden />
          {t('admin.requests.decline')}
        </Button>
      </div>
    </>
  )
}
