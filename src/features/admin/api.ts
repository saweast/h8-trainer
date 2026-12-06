import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Equipment, MuscleGroup } from '@/data/exercises'
import { isLanguage, type Language } from '@/i18n'
import type { DeletionPreview } from '@/features/account/api'
import type { WorkoutSummary } from '@/features/workout/api'
import type { CohortCell } from '@/lib/adminAnalytics'
import type { AnnouncementAudience } from '@/lib/announcements'
import type { ActivityDay, AdminPeriod } from '@/lib/adminSeries'
import { browserTimeZone } from '@/lib/dates'
import { supabase } from '@/lib/supabase'

// All admin reads go through security-definer RPCs that check `is_admin` in the database.

export interface AdminUser {
  id: string
  displayName: string
  avatarUrl: string | null
  isAdmin: boolean
  canBeTrainer: boolean
  isTrainer: boolean
  createdAt: string
  clientsCount: number
  /** Own finished workouts, whoever logged them */
  workoutsCount: number
  /** Finished workouts this user logged for others (trainer sessions) */
  sessionsCount: number
  /** Last own workout or session */
  lastWorkoutAt: string | null
  /** Last local day the app was opened, "YYYY-MM-DD" */
  lastOpenedOn: string | null
  blockedAt: string | null
  blockReason: string | null
}

const usersKey = ['admin', 'users'] as const
const userKey = (userId: string) => ['admin', 'user', userId] as const

export function useAdminUsers(enabled = true) {
  return useQuery({
    queryKey: usersKey,
    enabled: Boolean(supabase) && enabled,
    queryFn: async (): Promise<AdminUser[]> => {
      const { data, error } = await supabase!.rpc('admin_users')
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        isAdmin: r.is_admin,
        canBeTrainer: r.can_be_trainer,
        isTrainer: r.is_trainer,
        createdAt: r.created_at,
        clientsCount: r.clients_count,
        workoutsCount: r.workouts_count,
        sessionsCount: r.sessions_count,
        lastWorkoutAt: r.last_workout_at ?? null,
        lastOpenedOn: r.last_opened_on ?? null,
        blockedAt: r.blocked_at ?? null,
        blockReason: r.block_reason ?? null,
      }))
    },
  })
}

/** Allow / forbid becoming a trainer. Forbidding also switches trainer mode off. */
export function useSetCanBeTrainer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, allowed }: { userId: string; allowed: boolean }) => {
      const { error } = await supabase!.rpc('admin_set_can_be_trainer', { p_user: userId, p_allowed: allowed })
      if (error) throw error
    },
    // Optimistic: the switch flips immediately, rolls back on error.
    onMutate: async ({ userId, allowed }) => {
      await queryClient.cancelQueries({ queryKey: usersKey })
      await queryClient.cancelQueries({ queryKey: userKey(userId) })
      const previous = queryClient.getQueryData<AdminUser[]>(usersKey)
      const previousUser = queryClient.getQueryData<AdminUserDetail | null>(userKey(userId))
      queryClient.setQueryData<AdminUser[]>(usersKey, (old) =>
        old?.map((u) => (u.id === userId ? { ...u, canBeTrainer: allowed, isTrainer: u.isTrainer && allowed } : u)),
      )
      queryClient.setQueryData<AdminUserDetail | null>(userKey(userId), (old) =>
        old ? { ...old, canBeTrainer: allowed, isTrainer: old.isTrainer && allowed } : old,
      )
      return { previous, previousUser }
    },
    onError: (_error, { userId }, context) => {
      if (context?.previous) queryClient.setQueryData(usersKey, context.previous)
      if (context?.previousUser) queryClient.setQueryData(userKey(userId), context.previousUser)
    },
    onSettled: (_data, _error, { userId }) => {
      void queryClient.invalidateQueries({ queryKey: usersKey })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'actions'] })
      void queryClient.invalidateQueries({ queryKey: userKey(userId) })
      // Switching the permission on settles a pending request.
      void queryClient.invalidateQueries({ queryKey: ['admin', 'trainer-requests'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'badges'] })
      // The admin may have changed their own permission.
      void queryClient.invalidateQueries({ queryKey: ['profile', userId] })
    },
  })
}

export interface AdminClient {
  athleteId: string
  displayName: string
  avatarUrl: string | null
  /** false = created by the trainer without an account, true = joined through an invite */
  hasAccount: boolean
  linkedAt: string
  workoutsCount: number
  lastWorkoutAt: string | null
}

export function useAdminTrainerClients(trainerId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'trainer-clients', trainerId],
    enabled: Boolean(supabase && trainerId) && enabled,
    queryFn: async (): Promise<AdminClient[]> => {
      const { data, error } = await supabase!.rpc('admin_trainer_clients', { p_trainer: trainerId! })
      if (error) throw error
      return data.map((r) => ({
        athleteId: r.athlete_id,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        hasAccount: r.has_account,
        linkedAt: r.linked_at,
        workoutsCount: r.workouts_count,
        lastWorkoutAt: r.last_workout_at,
      }))
    },
  })
}

export function useAdminAthleteWorkouts(athleteId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'athlete-workouts', athleteId],
    enabled: Boolean(supabase && athleteId) && enabled,
    queryFn: async (): Promise<WorkoutSummary[]> => {
      const { data, error } = await supabase!.rpc('admin_athlete_workouts', { p_athlete: athleteId! })
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        title: r.title ?? '',
        startedAt: r.started_at,
        finishedAt: r.finished_at,
        pausedS: r.paused_s ?? 0,
        membershipId: r.membership_id,
        exerciseCount: r.exercise_count ?? 0,
        setCount: r.set_count ?? 0,
        volumeKg: Number(r.volume_kg ?? 0),
      }))
    },
  })
}

export interface AdminWorkoutSet {
  id: string
  position: number
  weightKg: number
  reps: number
  isWarmup: boolean
  isDrop: boolean
  rpe: number | null
  completed: boolean
}

export interface AdminWorkout {
  id: string
  athleteId: string
  athleteName: string
  title: string
  startedAt: string
  finishedAt: string | null
  /** The break of a continued workout: not part of its duration. */
  pausedS: number
  notes: string | null
  membershipId: string | null
  exercises: { id: string; slug: string | null; name: string; notes: string | null; sets: AdminWorkoutSet[] }[]
}

interface AdminWorkoutJson {
  id: string
  athlete_id: string
  athlete_name: string
  title: string
  started_at: string
  finished_at: string | null
  paused_s?: number
  notes: string | null
  membership_id: string | null
  exercises: {
    id: string
    slug: string | null
    name: string
    notes: string | null
    sets: {
      id: string
      position: number
      weight_kg: number | string
      reps: number
      is_warmup: boolean
      is_drop: boolean
      rpe: number | string | null
      completed: boolean
    }[]
  }[]
}

export function useAdminWorkout(workoutId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'workout', workoutId],
    enabled: Boolean(supabase && workoutId) && enabled,
    queryFn: async (): Promise<AdminWorkout | null> => {
      const { data, error } = await supabase!.rpc('admin_workout', { p_workout: workoutId! })
      if (error) throw error
      if (!data) return null
      const w = data as unknown as AdminWorkoutJson
      return {
        id: w.id,
        athleteId: w.athlete_id,
        athleteName: w.athlete_name,
        title: w.title,
        startedAt: w.started_at,
        finishedAt: w.finished_at,
        pausedS: w.paused_s ?? 0,
        notes: w.notes,
        membershipId: w.membership_id,
        exercises: w.exercises.map((e) => ({
          id: e.id,
          slug: e.slug,
          name: e.name,
          notes: e.notes,
          sets: e.sets.map((s) => ({
            id: s.id,
            position: s.position,
            weightKg: Number(s.weight_kg),
            reps: s.reps,
            isWarmup: s.is_warmup,
            isDrop: s.is_drop,
            rpe: s.rpe === null ? null : Number(s.rpe),
            completed: s.completed,
          })),
        })),
      }
    },
  })
}

// Overview ------------------------------------------------------------------------------------

export interface AdminOverview {
  from: string
  to: string
  usersTotal: number
  usersNew: number
  usersNewPrev: number
  trainers: number
  clients: number
  clientsOffline: number
  workouts: number
  workoutsWithTrainer: number
  workoutsPrev: number
  trained: number
  trainedPrev: number
  opened: number
  openedPrev: number
  live: number
  /** First day app opens were recorded; null before anyone opened the app with tracking on. */
  trackingSince: string | null
}

interface AdminOverviewJson {
  from: string
  to: string
  users_total: number
  users_new: number
  users_new_prev: number
  trainers: number
  clients: number
  clients_offline: number
  workouts: number
  workouts_with_trainer: number
  workouts_prev: number
  trained: number
  trained_prev: number
  opened: number
  opened_prev: number
  live: number
  tracking_since: string | null
}

export function useAdminOverview(period: AdminPeriod) {
  return useQuery({
    queryKey: ['admin', 'overview', period],
    enabled: Boolean(supabase),
    refetchInterval: 60_000,
    queryFn: async (): Promise<AdminOverview> => {
      const { data, error } = await supabase!.rpc('admin_overview', { p_days: period, p_tz: browserTimeZone() })
      if (error) throw error
      const o = data as unknown as AdminOverviewJson
      return {
        from: o.from,
        to: o.to,
        usersTotal: o.users_total,
        usersNew: o.users_new,
        usersNewPrev: o.users_new_prev,
        trainers: o.trainers,
        clients: o.clients,
        clientsOffline: o.clients_offline,
        workouts: o.workouts,
        workoutsWithTrainer: o.workouts_with_trainer,
        workoutsPrev: o.workouts_prev,
        trained: o.trained,
        trainedPrev: o.trained_prev,
        opened: o.opened,
        openedPrev: o.opened_prev,
        live: o.live,
        trackingSince: o.tracking_since,
      }
    },
  })
}

export function useAdminActivitySeries(period: AdminPeriod) {
  return useQuery({
    queryKey: ['admin', 'activity-series', period],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<ActivityDay[]> => {
      const { data, error } = await supabase!.rpc('admin_activity_series', { p_days: period, p_tz: browserTimeZone() })
      if (error) throw error
      return data.map((r) => ({
        day: r.day,
        usersTotal: r.users_total,
        usersNew: r.users_new,
        workoutsSelf: r.workouts_self,
        workoutsWithTrainer: r.workouts_with_trainer,
        trained: { d: r.trained_d, w: r.trained_w, m: r.trained_m },
        opened: { d: r.opened_d ?? null, w: r.opened_w ?? null, m: r.opened_m ?? null },
      }))
    },
  })
}

export interface AdminLiveWorkout {
  id: string
  title: string
  startedAt: string
  /** The break, if the workout was finished and continued. */
  pausedS: number
  lastActivityAt: string
  athleteId: string
  athleteName: string
  athleteAvatarUrl: string | null
  /** Set when a trainer (not the athlete's own account) is running the session. */
  trainerId: string | null
  trainerName: string | null
  groupId: string | null
  exerciseCount: number
  doneSets: number
}

export function useAdminLiveWorkouts() {
  return useQuery({
    queryKey: ['admin', 'live-workouts'],
    enabled: Boolean(supabase),
    refetchInterval: 30_000,
    queryFn: async (): Promise<AdminLiveWorkout[]> => {
      const { data, error } = await supabase!.rpc('admin_live_workouts')
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        title: r.title ?? '',
        startedAt: r.started_at,
        pausedS: r.paused_s ?? 0,
        lastActivityAt: r.last_activity_at,
        athleteId: r.athlete_id,
        athleteName: r.athlete_name,
        athleteAvatarUrl: r.athlete_avatar_url ?? null,
        trainerId: r.trainer_id ?? null,
        trainerName: r.trainer_name ?? null,
        groupId: r.group_id ?? null,
        exerciseCount: r.exercise_count,
        doneSets: r.done_sets,
      }))
    },
  })
}

// One user ------------------------------------------------------------------------------------

export interface AdminUserDetail {
  id: string
  displayName: string
  avatarUrl: string | null
  isAdmin: boolean
  canBeTrainer: boolean
  isTrainer: boolean
  locale: string
  createdAt: string
  athleteId: string | null
  workoutsCount: number
  workoutsWithTrainer: number
  sessionsCount: number
  lastWorkoutAt: string | null
  lastOpenedOn: string | null
  openedDays30: number
  clientsCount: number
  trainers: { id: string; displayName: string }[]
  customExercises: number
  templates: number
  programs: number
  planTemplates: number
  clientPlans: number
  blockedAt: string | null
  blockReason: string | null
}

interface AdminUserJson {
  id: string
  display_name: string
  avatar_url: string | null
  is_admin: boolean
  can_be_trainer: boolean
  is_trainer: boolean
  locale: string
  created_at: string
  athlete_id: string | null
  workouts_count: number
  workouts_with_trainer: number
  sessions_count: number
  last_workout_at: string | null
  last_opened_on: string | null
  opened_days_30: number
  clients_count: number
  trainers: { id: string; display_name: string }[]
  custom_exercises: number
  templates: number
  programs: number
  plan_templates: number
  client_plans: number
  blocked_at: string | null
  block_reason: string | null
}

export function useAdminUser(userId: string | undefined) {
  return useQuery({
    queryKey: userKey(userId ?? ''),
    enabled: Boolean(supabase && userId),
    queryFn: async (): Promise<AdminUserDetail | null> => {
      const { data, error } = await supabase!.rpc('admin_user', { p_user: userId! })
      if (error) throw error
      if (!data) return null
      const u = data as unknown as AdminUserJson
      return {
        id: u.id,
        displayName: u.display_name,
        avatarUrl: u.avatar_url,
        isAdmin: u.is_admin,
        canBeTrainer: u.can_be_trainer,
        isTrainer: u.is_trainer,
        locale: u.locale,
        createdAt: u.created_at,
        athleteId: u.athlete_id,
        workoutsCount: u.workouts_count,
        workoutsWithTrainer: u.workouts_with_trainer,
        sessionsCount: u.sessions_count,
        lastWorkoutAt: u.last_workout_at,
        lastOpenedOn: u.last_opened_on,
        openedDays30: u.opened_days_30,
        clientsCount: u.clients_count,
        trainers: u.trainers.map((t) => ({ id: t.id, displayName: t.display_name })),
        customExercises: u.custom_exercises,
        templates: u.templates,
        programs: u.programs,
        planTemplates: u.plan_templates,
        clientPlans: u.client_plans,
        blockedAt: u.blocked_at ?? null,
        blockReason: u.block_reason ?? null,
      }
    },
  })
}

// Content feed --------------------------------------------------------------------------------

export type ContentKind = 'exercise' | 'template' | 'program' | 'plan'

export interface AdminContentItem {
  kind: ContentKind
  id: string
  name: string
  ownerId: string
  ownerName: string
  ownerAvatarUrl: string | null
  createdAt: string
  info: {
    muscle_group?: string
    equipment?: string
    archived?: boolean
    uses?: number
    exercises?: number
    templates?: number
    weeks?: number
    days?: number
    athlete_name?: string | null
  }
}

const CONTENT_PAGE = 50

export function useAdminContent(kind: ContentKind | null, ownerId: string | null) {
  return useInfiniteQuery({
    queryKey: ['admin', 'content', kind, ownerId],
    enabled: Boolean(supabase),
    initialPageParam: null as { before: string; beforeId: string } | null,
    queryFn: async ({ pageParam }): Promise<AdminContentItem[]> => {
      const { data, error } = await supabase!.rpc('admin_content', {
        p_kind: kind ?? undefined,
        p_owner: ownerId ?? undefined,
        p_before: pageParam?.before,
        p_before_id: pageParam?.beforeId,
        p_limit: CONTENT_PAGE,
      })
      if (error) throw error
      return data.map((r) => ({
        kind: r.kind as ContentKind,
        id: r.id,
        name: r.name,
        ownerId: r.owner_id,
        ownerName: r.owner_name ?? '',
        ownerAvatarUrl: r.owner_avatar_url ?? null,
        createdAt: r.created_at,
        info: (r.info ?? {}) as AdminContentItem['info'],
      }))
    },
    getNextPageParam: (last) => {
      if (last.length < CONTENT_PAGE) return null
      const tail = last[last.length - 1]
      return { before: tail.createdAt, beforeId: tail.id }
    },
  })
}

// CSV export ----------------------------------------------------------------------------------

export interface AdminExportWorkout {
  day: string
  startedAt: string
  finishedAt: string
  pausedS: number
  athleteName: string
  athleteHasAccount: boolean
  trainerName: string | null
  title: string
  isGroup: boolean
  exerciseCount: number
  setCount: number
  volumeKg: number
}

/** Finished workouts of the last `period` days, oldest first (one-off fetch for a download). */
export async function fetchAdminWorkoutsExport(period: AdminPeriod): Promise<AdminExportWorkout[]> {
  const { data, error } = await supabase!.rpc('admin_workouts_export', { p_days: period, p_tz: browserTimeZone() })
  if (error) throw error
  return data.map((r) => ({
    day: r.day,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    pausedS: r.paused_s ?? 0,
    athleteName: r.athlete_name,
    athleteHasAccount: r.athlete_has_account,
    trainerName: r.trainer_name ?? null,
    title: r.title ?? '',
    isGroup: r.is_group,
    exerciseCount: r.exercise_count ?? 0,
    setCount: r.set_count ?? 0,
    volumeKg: Number(r.volume_kg ?? 0),
  }))
}

// Analytics -----------------------------------------------------------------------------------

export function useAdminRetention(weeks: number) {
  return useQuery({
    queryKey: ['admin', 'retention', weeks],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<CohortCell[]> => {
      const { data, error } = await supabase!.rpc('admin_retention_cohorts', { p_weeks: weeks, p_tz: browserTimeZone() })
      if (error) throw error
      return data.map((r) => ({ cohort: r.cohort, cohortSize: r.cohort_size, weekIndex: r.week_index, active: r.active }))
    },
  })
}

export interface AdminTrainerStats {
  trainerId: string
  displayName: string
  avatarUrl: string | null
  isTrainer: boolean
  clients: number
  clientsOffline: number
  /** Clients with a finished workout in the period */
  clientsActive: number
  sessions: number
  sessionsPrev: number
  groupSessions: number
  packagesActive: number
  packagesExpiring: number
  invitesCreated: number
  invitesUsed: number
}

export function useAdminTrainers(period: AdminPeriod) {
  return useQuery({
    queryKey: ['admin', 'trainers', period],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminTrainerStats[]> => {
      const { data, error } = await supabase!.rpc('admin_trainers', { p_days: period, p_tz: browserTimeZone() })
      if (error) throw error
      return data.map((r) => ({
        trainerId: r.trainer_id,
        displayName: r.display_name,
        avatarUrl: r.avatar_url ?? null,
        isTrainer: r.is_trainer,
        clients: r.clients,
        clientsOffline: r.clients_offline,
        clientsActive: r.clients_active,
        sessions: r.sessions,
        sessionsPrev: r.sessions_prev,
        groupSessions: r.group_sessions,
        packagesActive: r.packages_active,
        packagesExpiring: r.packages_expiring,
        invitesCreated: r.invites_created,
        invitesUsed: r.invites_used,
      }))
    },
  })
}

export interface AdminExerciseStat {
  exerciseId: string
  slug: string | null
  name: string
  muscleGroup: string
  equipment: string
  isCustom: boolean
  workouts: number
  athletes: number
  sets: number
  workoutsAllTime: number
}

export function useAdminExerciseStats(period: AdminPeriod) {
  return useQuery({
    queryKey: ['admin', 'exercise-stats', period],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminExerciseStat[]> => {
      const { data, error } = await supabase!.rpc('admin_exercise_stats', { p_days: period, p_tz: browserTimeZone() })
      if (error) throw error
      return data.map((r) => ({
        exerciseId: r.exercise_id,
        slug: r.slug ?? null,
        name: r.name,
        muscleGroup: r.muscle_group,
        equipment: r.equipment,
        isCustom: r.is_custom,
        workouts: r.workouts,
        athletes: r.athletes,
        sets: r.sets,
        workoutsAllTime: r.workouts_all_time,
      }))
    },
  })
}

// Moderation ----------------------------------------------------------------------------------

export interface AdminCustomExercise {
  id: string
  name: string
  muscleGroup: MuscleGroup
  equipment: Equipment
  ownerId: string
  ownerName: string
  ownerAvatarUrl: string | null
  createdAt: string
  archived: boolean
  hasGuide: boolean
  workouts: number
  athletes: number
  templates: number
  planRows: number
}

const customExercisesKey = ['admin', 'custom-exercises'] as const

export function useAdminCustomExercises() {
  return useQuery({
    queryKey: customExercisesKey,
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminCustomExercise[]> => {
      const { data, error } = await supabase!.rpc('admin_custom_exercises')
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        name: r.name,
        muscleGroup: r.muscle_group,
        equipment: r.equipment,
        ownerId: r.owner_id,
        ownerName: r.owner_name ?? '',
        ownerAvatarUrl: r.owner_avatar_url ?? null,
        createdAt: r.created_at,
        archived: r.archived,
        hasGuide: r.has_guide,
        workouts: r.workouts,
        athletes: r.athletes,
        templates: r.templates,
        planRows: r.plan_rows,
      }))
    },
  })
}

export interface AdminAction {
  id: string
  adminName: string
  action: 'merge_exercise' | 'set_can_be_trainer' | 'block_user' | 'unblock_user' | 'delete_user' | 'trainer_request'
  targetId: string | null
  targetName: string | null
  details: Record<string, unknown>
  createdAt: string
}

export function useAdminActions(limit = 30) {
  return useQuery({
    queryKey: ['admin', 'actions', limit],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminAction[]> => {
      const { data, error } = await supabase!.rpc('admin_actions_log', { p_limit: limit })
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        adminName: r.admin_name ?? '',
        action: r.action as AdminAction['action'],
        targetId: r.target_id ?? null,
        targetName: r.target_name ?? null,
        details: (r.details ?? {}) as Record<string, unknown>,
        createdAt: r.created_at,
      }))
    },
  })
}

export interface DataQuality {
  stuck: { id: string; title: string; started_at: string; last_activity_at: string; athlete_name: string; trainer_name: string | null; done_sets: number }[]
  empty: { id: string; title: string; started_at: string; athlete_name: string; charged: boolean }[]
  outliers: {
    set_id: string
    workout_id: string
    started_at: string
    athlete_name: string
    slug: string | null
    exercise_name: string
    weight_kg: number | string
    reps: number
    prev_best: number | string | null
    reason: 'heavy' | 'reps' | 'jump'
  }[]
  similar_clients: {
    trainer_id: string
    trainer_name: string
    name: string
    clients: { athlete_id: string; name: string; has_account: boolean }[]
  }[]
}

export function useAdminDataQuality() {
  return useQuery({
    queryKey: ['admin', 'data-quality'],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<DataQuality> => {
      const { data, error } = await supabase!.rpc('admin_data_quality')
      if (error) throw error
      return data as unknown as DataQuality
    },
  })
}

// Accounts ------------------------------------------------------------------------------------

function useAccountChange<TInput extends { userId: string }>(run: (input: TInput) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: (_data, _error, { userId }) => {
      void queryClient.invalidateQueries({ queryKey: usersKey })
      void queryClient.invalidateQueries({ queryKey: userKey(userId) })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'actions'] })
    },
  })
}

/** Blocks sign-in for a user (not an admin, not yourself) and shows them the reason. */
export function useBlockUser() {
  return useAccountChange(async ({ userId, reason }: { userId: string; reason: string }) => {
    const { error } = await supabase!.rpc('admin_block_user', { p_user: userId, p_reason: reason })
    if (error) throw error
  })
}

export function useUnblockUser() {
  return useAccountChange(async ({ userId }: { userId: string }) => {
    const { error } = await supabase!.rpc('admin_unblock_user', { p_user: userId })
    if (error) throw error
  })
}

export function useAdminDeletionPreview(userId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'deletion-preview', userId],
    enabled: Boolean(supabase && userId) && enabled,
    staleTime: 0,
    queryFn: async (): Promise<DeletionPreview | null> => {
      const { data, error } = await supabase!.rpc('admin_deletion_preview', { p_user: userId! })
      if (error) throw error
      return (data as unknown as DeletionPreview | null) ?? null
    },
  })
}

/** Deletes a user's account and data for good (not an admin, not yourself). */
export function useAdminDeleteUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId }: { userId: string }) => {
      const { error } = await supabase!.rpc('admin_delete_user', { p_user: userId })
      if (error) throw error
    },
    onSuccess: (_data, { userId }) => {
      queryClient.setQueryData<AdminUser[]>(usersKey, (old) => old?.filter((u) => u.id !== userId))
      queryClient.removeQueries({ queryKey: userKey(userId) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
    },
  })
}

// Trainer requests ----------------------------------------------------------------------------

export interface AdminTrainerRequest {
  id: string
  userId: string
  displayName: string
  avatarUrl: string | null
  registeredAt: string
  workoutsCount: number
  canBeTrainer: boolean
  message: string | null
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  declineReason: string | null
  createdAt: string
  decidedAt: string | null
  decidedByName: string | null
}

/** Pending requests (oldest first) or the decided history (newest first). */
export function useAdminTrainerRequests(history: boolean) {
  return useQuery({
    queryKey: ['admin', 'trainer-requests', history],
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminTrainerRequest[]> => {
      const { data, error } = await supabase!.rpc('admin_trainer_requests', { p_history: history })
      if (error) throw error
      return data.map((r) => ({
        id: r.id,
        userId: r.user_id,
        displayName: r.display_name,
        avatarUrl: r.avatar_url ?? null,
        registeredAt: r.registered_at,
        workoutsCount: r.workouts_count,
        canBeTrainer: r.can_be_trainer,
        message: r.message ?? null,
        status: r.status as AdminTrainerRequest['status'],
        declineReason: r.decline_reason ?? null,
        createdAt: r.created_at,
        decidedAt: r.decided_at ?? null,
        decidedByName: r.decided_by_name ?? null,
      }))
    },
  })
}

export function useDecideTrainerRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, approve, reason }: { id: string; approve: boolean; reason?: string }) => {
      const { error } = await supabase!.rpc('admin_decide_trainer_request', { p_id: id, p_approve: approve, p_reason: reason })
      if (error) throw error
    },
    onSuccess: (_data, { id }) => {
      queryClient.setQueryData<AdminTrainerRequest[]>(['admin', 'trainer-requests', false], (old) => old?.filter((r) => r.id !== id))
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'trainer-requests'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'badges'] })
      void queryClient.invalidateQueries({ queryKey: usersKey })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'actions'] })
    },
  })
}

export interface AdminBadges {
  trainerRequests: number
}

/** Small counters for the admin's links (pending trainer requests). */
export function useAdminBadges(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'badges'],
    enabled: Boolean(supabase) && enabled,
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<AdminBadges> => {
      const { data, error } = await supabase!.rpc('admin_badges')
      if (error) throw error
      const b = data as unknown as { trainer_requests: number }
      return { trainerRequests: b.trainer_requests }
    },
  })
}

// Announcements -------------------------------------------------------------------------------

export interface AdminAnnouncement {
  id: string
  title: string
  body: string
  linkUrl: string | null
  linkLabel: string | null
  important: boolean
  audience: AnnouncementAudience
  audienceUsers: string[]
  audienceTrainer: string | null
  audienceTrainerName: string | null
  lang: Language | null
  startsAt: string
  endsAt: string | null
  createdByName: string | null
  audienceSize: number
  seen: number
  dismissed: number
}

const announcementsKey = ['admin', 'announcements'] as const

export function useAdminAnnouncements() {
  return useQuery({
    queryKey: announcementsKey,
    enabled: Boolean(supabase),
    queryFn: async (): Promise<AdminAnnouncement[]> => {
      const { data, error } = await supabase!.rpc('admin_announcements')
      if (error) throw error
      return data.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body ?? '',
        linkUrl: a.link_url ?? null,
        linkLabel: a.link_label ?? null,
        important: a.important,
        audience: a.audience as AnnouncementAudience,
        audienceUsers: a.audience_users ?? [],
        audienceTrainer: a.audience_trainer ?? null,
        audienceTrainerName: a.audience_trainer_name ?? null,
        lang: isLanguage(a.lang) ? a.lang : null,
        startsAt: a.starts_at,
        endsAt: a.ends_at ?? null,
        createdByName: a.created_by_name ?? null,
        audienceSize: a.audience_size,
        seen: a.seen,
        dismissed: a.dismissed,
      }))
    },
  })
}

export interface AnnouncementDraft {
  id: string | null
  title: string
  body: string
  linkUrl: string
  linkLabel: string
  important: boolean
  audience: AnnouncementAudience
  audienceUsers: string[]
  audienceTrainer: string | null
  lang: Language | null
  startsAt: string | null
  endsAt: string | null
}

export function useSaveAnnouncement() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (d: AnnouncementDraft) => {
      const { error } = await supabase!.rpc('admin_save_announcement', {
        p_id: d.id ?? undefined,
        p_title: d.title.trim(),
        p_body: d.body.trim(),
        p_important: d.important,
        p_audience: d.audience,
        p_link_url: d.linkUrl.trim() || undefined,
        p_link_label: d.linkLabel.trim() || undefined,
        p_audience_users: d.audience === 'users' ? d.audienceUsers : [],
        p_audience_trainer: d.audience === 'trainer_clients' ? (d.audienceTrainer ?? undefined) : undefined,
        p_lang: d.lang ?? undefined,
        p_starts_at: d.startsAt ?? undefined,
        p_ends_at: d.endsAt ?? undefined,
      })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: announcementsKey }),
  })
}

export function useDeleteAnnouncement() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.rpc('admin_delete_announcement', { p_id: id })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: announcementsKey }),
  })
}

/** How many people the audience reaches right now (for the editor). */
export function useAnnouncementAudience(
  audience: AnnouncementAudience,
  users: string[],
  trainer: string | null,
  lang: Language | null,
) {
  return useQuery({
    queryKey: ['admin', 'announcement-audience', audience, users, trainer, lang],
    enabled: Boolean(supabase),
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase!.rpc('admin_announcement_audience', {
        p_audience: audience,
        p_users: audience === 'users' ? users : [],
        p_trainer: audience === 'trainer_clients' ? (trainer ?? undefined) : undefined,
        p_lang: lang ?? undefined,
      })
      if (error) throw error
      return data
    },
  })
}
