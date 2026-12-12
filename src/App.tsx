import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { lazy, Suspense } from 'react'
import { ThemeProvider } from 'next-themes'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { ScrollToTop } from '@/components/layout/ScrollToTop'
import { StagingBadge } from '@/components/layout/StagingBadge'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { ModeProvider } from '@/features/mode/ModeProvider'
import { features } from '@/lib/features'
import { persistOptions, queryClient } from '@/lib/queryClient'
import { RouteFallback } from '@/components/common/RouteFallback'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'

// Everything past the first screen loads on demand (charts, workout screen, …).
const ExercisesPage = lazy(() => import('@/pages/ExercisesPage').then((m) => ({ default: m.ExercisesPage })))
const ExerciseDetailPage = lazy(() =>
  import('@/features/progress/ExerciseDetailPage').then((m) => ({ default: m.ExerciseDetailPage })),
)
const HistoryPage = lazy(() => import('@/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })))
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((m) => ({ default: m.ProgressPage })))
const TemplatesPage = lazy(() => import('@/pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })))
const TrainerClientsPage = lazy(() => import('@/pages/TrainerClientsPage').then((m) => ({ default: m.TrainerClientsPage })))
const TemplateEditorPage = lazy(() =>
  import('@/features/templates/TemplateEditorPage').then((m) => ({ default: m.TemplateEditorPage })),
)
const PlanEditorPage = lazy(() => import('@/features/plans/PlanEditorPage').then((m) => ({ default: m.PlanEditorPage })))
const ProgramEditorPage = lazy(() =>
  import('@/features/templates/ProgramEditorPage').then((m) => ({ default: m.ProgramEditorPage })),
)
const BodyPage = lazy(() => import('@/features/body/BodyPage').then((m) => ({ default: m.BodyPage })))
const AchievementsPage = lazy(() =>
  import('@/features/achievements/AchievementsPage').then((m) => ({ default: m.AchievementsPage })),
)
const LeaderboardPage = lazy(() =>
  import('@/features/leaderboard/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
)
const ClientPage = lazy(() => import('@/features/trainer/ClientPage').then((m) => ({ default: m.ClientPage })))
const InvitePage = lazy(() => import('@/features/trainer/InvitePage').then((m) => ({ default: m.InvitePage })))
const AdminOverviewPage = lazy(() =>
  import('@/features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })),
)
const AdminUsersPage = lazy(() => import('@/features/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })))
const AdminUserPage = lazy(() => import('@/features/admin/AdminUserPage').then((m) => ({ default: m.AdminUserPage })))
const AdminContentPage = lazy(() =>
  import('@/features/admin/AdminContentPage').then((m) => ({ default: m.AdminContentPage })),
)
const AdminRetentionPage = lazy(() =>
  import('@/features/admin/AdminRetentionPage').then((m) => ({ default: m.AdminRetentionPage })),
)
const AdminTrainersPage = lazy(() =>
  import('@/features/admin/AdminTrainersPage').then((m) => ({ default: m.AdminTrainersPage })),
)
const AdminExercisesPage = lazy(() =>
  import('@/features/admin/AdminExercisesPage').then((m) => ({ default: m.AdminExercisesPage })),
)
const AdminModerationPage = lazy(() =>
  import('@/features/admin/AdminModerationPage').then((m) => ({ default: m.AdminModerationPage })),
)
const AdminQualityPage = lazy(() =>
  import('@/features/admin/AdminQualityPage').then((m) => ({ default: m.AdminQualityPage })),
)
const AdminLogPage = lazy(() => import('@/features/admin/AdminLogPage').then((m) => ({ default: m.AdminLogPage })))
const AdminTrainerRequestsPage = lazy(() =>
  import('@/features/admin/AdminTrainerRequestsPage').then((m) => ({ default: m.AdminTrainerRequestsPage })),
)
const AdminAnnouncementsPage = lazy(() =>
  import('@/features/admin/AdminAnnouncementsPage').then((m) => ({ default: m.AdminAnnouncementsPage })),
)
const AdminAthletePage = lazy(() => import('@/features/admin/AdminAthletePage').then((m) => ({ default: m.AdminAthletePage })))
const AdminWorkoutPage = lazy(() => import('@/features/admin/AdminWorkoutPage').then((m) => ({ default: m.AdminWorkoutPage })))
const RequireAdmin = lazy(() => import('@/features/admin/RequireAdmin').then((m) => ({ default: m.RequireAdmin })))
const GroupWorkoutPage = lazy(() =>
  import('@/features/workout/GroupWorkoutPage').then((m) => ({ default: m.GroupWorkoutPage })),
)
const WorkoutPage = lazy(() => import('@/features/workout/WorkoutPage').then((m) => ({ default: m.WorkoutPage })))

// "/" → "" (the app is served from the domain root)
const basename = import.meta.env.BASE_URL.replace(/\/$/, '')

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem storageKey="h8.theme" disableTransitionOnChange>
      <StagingBadge />
      {/* Restores the offline copy, then sends the workout writes left from last time. */}
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persistOptions}
        onSuccess={() => queryClient.resumePausedMutations()}
      >
        <AuthProvider>
          <ModeProvider>
            <BrowserRouter basename={basename}>
              <ScrollToTop />
              <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<RequireAuth />}>
                  {/* Full-screen: no app header or bottom navigation while training */}
                  <Route path="workout/:workoutId" element={<WorkoutPage />} />
                  <Route path="group/:groupId" element={<GroupWorkoutPage />} />
                  <Route path="templates/:templateId" element={<TemplateEditorPage />} />
                  <Route path="programs/:programId" element={<ProgramEditorPage />} />
                  <Route path="plans/:planId" element={<PlanEditorPage />} />
                  <Route element={<AppShell />}>
                    <Route index element={<HomePage />} />
                    <Route path="history" element={<HistoryPage />} />
                    <Route path="exercises" element={<ExercisesPage />} />
                    <Route path="exercises/:exerciseId" element={<ExerciseDetailPage />} />
                    <Route path="progress" element={<ProgressPage />} />
                    <Route path="profile" element={<ProfilePage />} />
                    <Route path="templates" element={<TemplatesPage />} />
                    <Route path="trainer" element={<TrainerClientsPage />} />
                    <Route path="trainer/clients/:athleteId" element={<ClientPage />} />
                    <Route path="body" element={<BodyPage />} />
                    {features.achievements ? <Route path="achievements" element={<AchievementsPage />} /> : null}
                    {features.leaderboard ? <Route path="leaderboard" element={<LeaderboardPage />} /> : null}
                    <Route path="invite/:code" element={<InvitePage />} />
                    <Route path="admin" element={<RequireAdmin />}>
                      <Route index element={<AdminOverviewPage />} />
                      <Route path="users" element={<AdminUsersPage />} />
                      <Route path="users/:userId" element={<AdminUserPage />} />
                      <Route path="users/:userId/clients/:athleteId" element={<AdminAthletePage />} />
                      <Route path="workouts/:workoutId" element={<AdminWorkoutPage />} />
                      <Route path="content" element={<AdminContentPage />} />
                      <Route path="retention" element={<AdminRetentionPage />} />
                      <Route path="trainers" element={<AdminTrainersPage />} />
                      <Route path="exercises" element={<AdminExercisesPage />} />
                      <Route path="moderation" element={<AdminModerationPage />} />
                      <Route path="quality" element={<AdminQualityPage />} />
                      <Route path="log" element={<AdminLogPage />} />
                      <Route path="requests" element={<AdminTrainerRequestsPage />} />
                      <Route path="announcements" element={<AdminAnnouncementsPage />} />
                    </Route>
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Route>
              </Routes>
              </Suspense>
            </BrowserRouter>
            {/* Below the sticky header so toasts never cover its buttons (e.g. "Finish"). */}
            <Toaster
              position="top-center"
              offset={{ top: 'calc(env(safe-area-inset-top) + 64px)' }}
              mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 64px)' }}
            />
          </ModeProvider>
        </AuthProvider>
      </PersistQueryClientProvider>
    </ThemeProvider>
  )
}
