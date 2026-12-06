import { format } from 'date-fns'
import { toCsv } from '@/lib/csv'
import { minutesBetween } from '@/lib/time'
import type { AdminExportWorkout, AdminUser } from './api'

type T = (key: string) => string

// Spreadsheet exports for the admin. Names only — no emails or other contact details.

export function usersCsv(users: AdminUser[], t: T): string {
  return toCsv(
    [
      t('admin.csv.name'),
      t('admin.csv.role'),
      t('admin.csv.canBeTrainer'),
      t('admin.csv.registered'),
      t('admin.csv.lastOpened'),
      t('admin.csv.lastWorkout'),
      t('admin.csv.workouts'),
      t('admin.csv.sessions'),
      t('admin.csv.clients'),
    ],
    users.map((u) => [
      u.displayName,
      [u.isAdmin ? 'admin' : null, u.isTrainer ? 'trainer' : null].filter(Boolean).join('+') || 'user',
      u.canBeTrainer,
      format(new Date(u.createdAt), 'yyyy-MM-dd'),
      u.lastOpenedOn,
      u.lastWorkoutAt ? format(new Date(u.lastWorkoutAt), 'yyyy-MM-dd HH:mm') : null,
      u.workoutsCount,
      u.sessionsCount,
      u.clientsCount,
    ]),
  )
}

export function workoutsCsv(workouts: AdminExportWorkout[], t: T): string {
  return toCsv(
    [
      t('admin.csv.date'),
      t('admin.csv.start'),
      t('admin.csv.minutes'),
      t('admin.csv.athlete'),
      t('admin.csv.hasAccount'),
      t('admin.csv.trainer'),
      t('admin.csv.title'),
      t('admin.csv.group'),
      t('admin.csv.exercises'),
      t('admin.csv.sets'),
      t('admin.csv.volume'),
    ],
    workouts.map((w) => [
      w.day,
      format(new Date(w.startedAt), 'HH:mm'),
      minutesBetween(w.startedAt, w.finishedAt, w.pausedS),
      w.athleteName,
      w.athleteHasAccount,
      w.trainerName,
      w.title,
      w.isGroup,
      w.exerciseCount,
      w.setCount,
      Math.round(w.volumeKg * 100) / 100,
    ]),
  )
}
