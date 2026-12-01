import { format } from 'date-fns'
import { Ban, Megaphone, ShieldOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { DeletionSummary } from '@/features/account/DeletionSummary'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import { useAdminDeleteUser, useAdminDeletionPreview, useBlockUser, useUnblockUser, type AdminUserDetail } from './api'

const REASON_MAX = 300

/** "Blocked since … : reason" banner for the admin's user page. */
export function BlockStatus({ user }: { user: AdminUserDetail }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  if (!user.blockedAt) return null
  return (
    <div className="flex gap-3 rounded-2xl bg-[var(--danger-muted)] p-4 text-sm text-[var(--danger-text)]" role="status">
      <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">
          {t('admin.account.blockedSince', { date: format(new Date(user.blockedAt), 'd MMM yyyy', { locale: dateLocale(lang) }) })}
        </p>
        {user.blockReason ? <p className="mt-0.5 whitespace-pre-wrap">{user.blockReason}</p> : null}
      </div>
    </div>
  )
}

type Sheet = 'block' | 'delete' | null

/** Block / unblock and delete, for anyone but yourself and other admins. */
export function AccountActions({ user }: { user: AdminUserDetail }) {
  const { t } = useTranslation()
  const [sheet, setSheet] = useState<Sheet>(null)
  const unblock = useUnblockUser()

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('admin.account.title')}</h2>
      <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
        <p className="text-xs text-muted-foreground">{t('admin.account.hint')}</p>
        {user.clientsCount ? <NotifyClientsButton trainerId={user.id} /> : null}
        <div className="grid grid-cols-2 gap-2">
          {user.blockedAt ? (
            <Button
              variant="secondary"
              size="touch"
              disabled={unblock.isPending}
              onClick={() =>
                unblock.mutate(
                  { userId: user.id },
                  {
                    onSuccess: () => toast.success(t('admin.account.unblocked')),
                    onError: () => toast.error(t('admin.account.error')),
                  },
                )
              }
            >
              <ShieldOff aria-hidden />
              {t('admin.account.unblock')}
            </Button>
          ) : (
            <Button variant="secondary" size="touch" onClick={() => setSheet('block')}>
              <Ban aria-hidden />
              {t('admin.account.block')}
            </Button>
          )}
          <Button variant="destructive" size="touch" onClick={() => setSheet('delete')}>
            <Trash2 aria-hidden />
            {t('admin.account.delete')}
          </Button>
        </div>
      </div>

      <Drawer open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
          {sheet === 'block' ? <BlockSheet user={user} onDone={() => setSheet(null)} /> : null}
          {sheet === 'delete' ? <DeleteSheet user={user} /> : null}
        </DrawerContent>
      </Drawer>
    </section>
  )
}

function BlockSheet({ user, onDone }: { user: AdminUserDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const block = useBlockUser()
  const [reason, setReason] = useState('')
  const ready = reason.trim().length > 0

  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{t('admin.account.blockTitle', { name: user.displayName })}</DrawerTitle>
        <DrawerDescription>{t('admin.account.blockHint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <label className="flex flex-col gap-1.5 text-sm">
          <span>{t('admin.account.reason')}</span>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
            rows={3}
            placeholder={t('admin.account.reasonPlaceholder')}
            className="rounded-xl"
          />
          <span className="tabular self-end text-xs text-muted-foreground">
            {reason.length}/{REASON_MAX}
          </span>
        </label>
        <Button
          variant="destructive"
          size="touch"
          disabled={!ready || block.isPending}
          onClick={() =>
            block.mutate(
              { userId: user.id, reason: reason.trim() },
              {
                onSuccess: () => {
                  toast.success(t('admin.account.blocked'))
                  onDone()
                },
                onError: () => toast.error(t('admin.account.error')),
              },
            )
          }
        >
          <Ban aria-hidden />
          {t('admin.account.blockConfirm')}
        </Button>
      </div>
    </>
  )
}

function DeleteSheet({ user }: { user: AdminUserDetail }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const preview = useAdminDeletionPreview(user.id, true)
  const remove = useAdminDeleteUser()
  const [typed, setTyped] = useState('')
  // Typing the person's name makes deleting the wrong account unlikely; nameless accounts use the word.
  const expected = user.displayName.trim() || t('account.confirmWord')
  const confirmed = typed.trim().toLocaleLowerCase() === expected.toLocaleLowerCase()

  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        <DrawerTitle className="font-heading text-lg">{t('admin.account.deleteTitle', { name: user.displayName })}</DrawerTitle>
        <DrawerDescription>{t('admin.account.deleteHint')}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {user.clientsCount ? (
          <div className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3">
            <p className="text-xs text-muted-foreground">{t('admin.account.notifyFirst')}</p>
            <NotifyClientsButton trainerId={user.id} />
          </div>
        ) : null}
        {preview.isPending ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : preview.data ? (
          <DeletionSummary preview={preview.data} />
        ) : (
          <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span>{t('account.typeToConfirm', { word: expected })}</span>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" placeholder={expected} className="h-11 rounded-xl" />
        </label>
        <Button
          variant="destructive"
          size="touch"
          disabled={!confirmed || remove.isPending}
          onClick={() =>
            remove.mutate(
              { userId: user.id },
              {
                onSuccess: () => {
                  toast.success(t('admin.account.deleted'))
                  navigate('/admin/users', { replace: true })
                },
                onError: () => toast.error(t('admin.account.error')),
              },
            )
          }
        >
          <Trash2 aria-hidden />
          {t('account.deleteForever')}
        </Button>
      </div>
    </>
  )
}

/** Opens the announcement editor aimed at this trainer's clients (e.g. before a block or deletion). */
function NotifyClientsButton({ trainerId }: { trainerId: string }) {
  const { t } = useTranslation()
  return (
    <Button asChild variant="secondary" size="touch">
      <Link to={`/admin/announcements?new=trainer_clients&trainer=${trainerId}`}>
        <Megaphone aria-hidden />
        {t('admin.account.notifyClients')}
      </Link>
    </Button>
  )
}
