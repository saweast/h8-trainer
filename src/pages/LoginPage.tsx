import { Ban, Info } from 'lucide-react'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'
import { toast } from 'sonner'
import { GoogleIcon } from '@/components/common/GoogleIcon'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/button'
import { SUPPORT_EMAIL } from '@/features/account/BlockedScreen'
import { useAuth } from '@/features/auth/authContext'
import { GoogleSignInButton } from '@/features/auth/GoogleSignInButton'
import { googleClientId } from '@/features/auth/googleIdentity'
import { StagingSignIn } from '@/features/auth/StagingSignIn'
import { isStaging } from '@/lib/appEnv'
import { isBannedError, takeAuthError } from '@/lib/authError'

export function LoginPage() {
  const { t } = useTranslation()
  const { status, isDemo, signInWithGoogle, enterDemo } = useAuth()
  const location = useLocation()
  const [pending, setPending] = useState(false)
  // A sign-in that came back refused because the account is blocked.
  const [banned] = useState(() => isBannedError(takeAuthError()))

  if (status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  const google = async () => {
    setPending(true)
    try {
      await signInWithGoogle()
    } catch {
      toast.error(t('login.error'))
      setPending(false)
    }
  }

  const redirectButton = (
    <Button
      size="xl"
      onClick={() => void google()}
      disabled={pending}
      className="bg-white text-zinc-900 hover:bg-zinc-100 dark:bg-white dark:hover:bg-zinc-200"
    >
      <GoogleIcon className="size-5" />
      {t('login.google')}
    </Button>
  )

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-safe pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col justify-center">
        <Logo className="text-6xl" />
        {/* The full app name must be visible text: Google's OAuth brand check matches it */}
        <h1 className="mt-6 font-heading text-2xl">{t('common.appName')}</h1>
        <p className="mt-2 max-w-xs text-lg text-muted-foreground">{t('login.tagline')}</p>
      </div>

      <div className="flex flex-col gap-3">
        {banned ? (
          <div className="flex gap-3 rounded-2xl bg-[var(--danger-muted)] p-4 text-sm text-[var(--danger-text)]" role="alert">
            <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              {t('login.banned')}{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-2">
                {SUPPORT_EMAIL}
              </a>
            </p>
          </div>
        ) : null}
        {isDemo ? (
          <>
            <div className="flex gap-3 rounded-2xl bg-warning-muted p-4 text-sm text-warning-text">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>{t('login.demoNotice')}</p>
            </div>
            <Button size="xl" onClick={enterDemo}>
              {t('login.demoEnter')}
            </Button>
          </>
        ) : googleClientId ? (
          <GoogleSignInButton clientId={googleClientId} fallback={redirectButton} />
        ) : (
          redirectButton
        )}
        {isStaging && !isDemo ? <StagingSignIn /> : null}
        <p className="text-center text-xs text-muted-foreground">
          <Trans
            i18nKey="login.privacy"
            components={{
              terms: <a href={`${import.meta.env.BASE_URL}terms.html`} className="underline underline-offset-2" />,
              privacy: <a href={`${import.meta.env.BASE_URL}privacy.html`} className="underline underline-offset-2" />,
            }}
          />
        </p>
      </div>
    </div>
  )
}
