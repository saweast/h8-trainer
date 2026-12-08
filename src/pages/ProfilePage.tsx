import { ChevronRight, Download, LayoutDashboard, Lock, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { CountBadge } from '@/components/common/CountBadge'
import { PageHeader } from '@/components/common/PageHeader'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { DeleteAccountDrawer } from '@/features/account/DeleteAccountDrawer'
import { AchievementsCard } from '@/features/achievements/AchievementsCard'
import { useMyAthleteId } from '@/features/athlete/useMyAthlete'
import { useAuth } from '@/features/auth/authContext'
import { useAdminBadges } from '@/features/admin/api'
import { useDataExport } from '@/features/export/useDataExport'
import { TrainerApprovedHint, TrainerRequestCard } from '@/features/trainerRequest/TrainerRequestCard'
import { useMode } from '@/features/mode/modeContext'
import { LeaderboardOptIn } from '@/features/leaderboard/LeaderboardOptIn'
import { AboutMeCard } from '@/features/profile/AboutMeCard'
import { availableLanguages, currentLanguage, LANGUAGE_LABELS, type Language } from '@/i18n'
import { features } from '@/lib/features'

type ThemeChoice = 'dark' | 'light' | 'system'

export function ProfilePage() {
  const { t, i18n } = useTranslation()
  const { user, isDemo, signOut } = useAuth()
  const { isTrainer, canBeTrainer, isAdmin, setIsTrainer, setMode } = useMode()
  const { theme = 'dark', setTheme } = useTheme()
  const navigate = useNavigate()
  const { data: athleteId } = useMyAthleteId()
  const dataExport = useDataExport({ athleteId, athleteUserId: user?.id ?? null, who: user?.displayName ?? '' })
  const [deleting, setDeleting] = useState(false)
  const badges = useAdminBadges(isAdmin)

  const toggleTrainer = (value: boolean) => {
    setIsTrainer(value)
    if (!value) {
      setMode('athlete')
      navigate('/profile', { replace: true })
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('profile.title')} />

      <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
        <UserAvatar name={user?.displayName ?? ''} src={user?.avatarUrl} className="size-12" />
        <div className="min-w-0">
          <p className="truncate font-medium">{user?.displayName}</p>
          {isDemo ? <p className="text-xs text-warning-text">{t('profile.demo')}</p> : null}
        </div>
      </div>

      {features.achievements ? <AchievementsCard athleteId={athleteId} /> : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">{t('profile.language')}</h2>
        <SegmentedControl<Language>
          ariaLabel={t('profile.language')}
          value={currentLanguage()}
          onChange={(lng) => void i18n.changeLanguage(lng)}
          options={availableLanguages().map((value) => ({ value, label: LANGUAGE_LABELS[value] }))}
        />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">{t('profile.theme')}</h2>
        <SegmentedControl<ThemeChoice>
          ariaLabel={t('profile.theme')}
          value={theme as ThemeChoice}
          onChange={setTheme}
          options={[
            { value: 'dark', label: t('profile.themeDark') },
            { value: 'light', label: t('profile.themeLight') },
            { value: 'system', label: t('profile.themeSystem') },
          ]}
        />
      </section>

      {canBeTrainer ? (
        <div className="flex flex-col gap-2">
          <TrainerApprovedHint userId={user?.id} isTrainer={isTrainer} />
          <label className="flex items-start gap-3 rounded-2xl border bg-card p-4">
            <div className="flex-1">
              <p className="text-sm font-medium">{t('profile.trainerMode')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('profile.trainerModeHint')}</p>
            </div>
            <Switch checked={isTrainer} onCheckedChange={toggleTrainer} aria-label={t('profile.trainerMode')} />
          </label>
        </div>
      ) : isDemo ? (
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-4">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="flex-1">
            <p className="text-sm font-medium">{t('profile.trainerMode')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('profile.trainerLocked')}</p>
          </div>
        </div>
      ) : (
        <TrainerRequestCard userId={user?.id} />
      )}

      {/* "About me" only feeds achievements and leaderboards: hidden while both are. */}
      {features.achievements || features.leaderboard ? <AboutMeCard userId={user?.id} athleteId={athleteId} /> : null}
      {features.leaderboard && !isDemo ? <LeaderboardOptIn userId={user?.id} className="-mt-2" /> : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">{t('export.myData')}</h2>
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t('export.myDataHint')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="touch"
              onClick={dataExport.exportWorkouts}
              disabled={!dataExport.available || dataExport.busy !== null}
            >
              <Download aria-hidden />
              {t('export.workouts')}
            </Button>
            <Button
              variant="secondary"
              size="touch"
              onClick={dataExport.exportBody}
              disabled={!dataExport.available || dataExport.busy !== null}
            >
              <Download aria-hidden />
              {t('export.body')}
            </Button>
          </div>
        </div>
      </section>

      {isAdmin ? (
        <Link
          to="/admin"
          className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-secondary/50"
        >
          <LayoutDashboard className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{t('admin.overview.title')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.overview.profileHint')}</p>
          </div>
          {badges.data?.trainerRequests ? <CountBadge count={badges.data.trainerRequests} /> : null}
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}

      <Button variant="secondary" size="touch" onClick={() => void signOut()}>
        <LogOut aria-hidden />
        {t('profile.signOut')}
      </Button>

      {isDemo ? null : (
        <>
          <Button variant="ghost" size="touch" className="text-[var(--danger-text)] hover:text-[var(--danger-text)]" onClick={() => setDeleting(true)}>
            {t('account.deleteTitle')}
          </Button>
          <DeleteAccountDrawer open={deleting} onOpenChange={setDeleting} />
        </>
      )}
    </div>
  )
}
