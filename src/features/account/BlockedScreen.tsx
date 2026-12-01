import { format } from 'date-fns'
import { Ban, LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/authContext'
import { currentLanguage } from '@/i18n'
import { dateLocale } from '@/lib/dates'
import type { AccountBlock } from './api'

export const SUPPORT_EMAIL = 'support@h8-trainer.com'

/** Shown instead of the app to a blocked person: why, since when, and whom to write to. */
export function BlockedScreen({ block }: { block: AccountBlock }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const lang = currentLanguage()
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-safe pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col justify-center gap-4">
        <Logo className="text-5xl" />
        <div className="flex items-center gap-2 text-[var(--danger-text)]">
          <Ban className="size-5" aria-hidden />
          <h1 className="font-heading text-2xl">{t('account.blockedTitle')}</h1>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            {t('account.blockedSince', { date: format(new Date(block.blockedAt), 'd MMMM yyyy', { locale: dateLocale(lang) }) })}
          </p>
          <p className="mt-1 text-sm whitespace-pre-wrap">{block.reason}</p>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('account.blockedHelp')}{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-foreground underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
        </p>
      </div>
      <Button variant="secondary" size="touch" onClick={() => void signOut()}>
        <LogOut aria-hidden />
        {t('profile.signOut')}
      </Button>
    </div>
  )
}
