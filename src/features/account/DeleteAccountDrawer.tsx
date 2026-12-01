import { useQueryClient } from '@tanstack/react-query'
import { Download, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useMyAthleteId } from '@/features/athlete/useMyAthlete'
import { useAuth } from '@/features/auth/authContext'
import { useDataExport } from '@/features/export/useDataExport'
import { useDeleteMyAccount, useDeletionPreview } from './api'
import { DeletionSummary } from './DeletionSummary'

/** Deleting your own account: what goes, a last chance to download it, then a typed confirmation. */
export function DeleteAccountDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">
        <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <DrawerTitle className="font-heading text-lg">{t('account.deleteTitle')}</DrawerTitle>
          <DrawerDescription>{t('account.deleteHint')}</DrawerDescription>
        </DrawerHeader>
        {open ? <Body /> : null}
      </DrawerContent>
    </Drawer>
  )
}

function Body() {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: athleteId } = useMyAthleteId()
  const preview = useDeletionPreview(true)
  const dataExport = useDataExport({ athleteId, athleteUserId: user?.id ?? null, who: user?.displayName ?? '' })
  const remove = useDeleteMyAccount()
  const [typed, setTyped] = useState('')
  const word = t('account.confirmWord')
  const confirmed = typed.trim().toLocaleUpperCase() === word.toLocaleUpperCase()

  const run = () =>
    remove.mutate(undefined, {
      onSuccess: async () => {
        queryClient.clear()
        try {
          await signOut()
        } catch {
          // the account is gone either way; the local session is cleared
        }
        toast.success(t('account.deleted'))
        navigate('/login', { replace: true })
      },
      onError: (error) =>
        toast.error(/last admin/i.test(error.message) ? t('account.lastAdmin') : t('account.deleteError')),
    })

  return (
    <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {preview.isPending ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : preview.data ? (
        <DeletionSummary preview={preview.data} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('admin.loadError')}</p>
      )}

      <section className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3">
        <p className="text-xs text-muted-foreground">{t('account.exportFirst')}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="touch" onClick={dataExport.exportWorkouts} disabled={!dataExport.available || dataExport.busy !== null}>
            <Download aria-hidden />
            {t('export.workouts')}
          </Button>
          <Button variant="secondary" size="touch" onClick={dataExport.exportBody} disabled={!dataExport.available || dataExport.busy !== null}>
            <Download aria-hidden />
            {t('export.body')}
          </Button>
        </div>
      </section>

      <label className="flex flex-col gap-1.5 text-sm">
        <span>{t('account.typeToConfirm', { word })}</span>
        <Input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder={word}
          className="h-11 rounded-xl"
        />
      </label>
      <Button variant="destructive" size="touch" disabled={!confirmed || remove.isPending} onClick={run}>
        <Trash2 aria-hidden />
        {t('account.deleteForever')}
      </Button>
    </div>
  )
}
