import { History } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/common/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { EXERCISE_CATALOG } from '@/data/exercises'
import { currentLanguage } from '@/i18n'
import { relativeDay } from '@/lib/dates'
import { useAdminActions, type AdminAction } from './api'
import { BackHeader } from './BackHeader'

/** Everything an admin changed: trainer permissions now, accounts and requests later. */
export function AdminLogPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const { data: actions, isPending, isError } = useAdminActions(100)
  const [today] = useState(() => new Date())

  const describe = (a: AdminAction) => {
    switch (a.action) {
      case 'merge_exercise': {
        // History from before merging was removed (migration 26).
        const slug = typeof a.details.target_slug === 'string' ? a.details.target_slug : ''
        const target = EXERCISE_CATALOG.find((e) => e.slug === slug)
        return t('admin.log.merge', {
          source: a.targetName ?? '—',
          target: target ? target[lang] : slug,
          count: Number(a.details.workout_exercises ?? 0),
        })
      }
      case 'set_can_be_trainer':
        return a.details.allowed ? t('admin.log.allow', { name: a.targetName ?? '—' }) : t('admin.log.deny', { name: a.targetName ?? '—' })
      case 'block_user':
        return t('admin.log.block', { name: a.targetName ?? '—', reason: String(a.details.reason ?? '') })
      case 'trainer_request':
        return a.details.approved
          ? t('admin.log.requestApproved', { name: a.targetName ?? '—' })
          : t('admin.log.requestDeclined', { name: a.targetName ?? '—', reason: String(a.details.reason ?? '') })
      case 'unblock_user':
        return t('admin.log.unblock', { name: a.targetName ?? '—' })
      case 'delete_user':
        // The account is gone and its name with it; only what was removed remains.
        return t(a.details.was_trainer ? 'admin.log.deleteTrainer' : 'admin.log.deleteUser', {
          count: Number(a.details.workouts ?? 0),
          clients: Number(a.details.offline_clients ?? 0),
        })
      default:
        return t('admin.log.other', { action: a.action, name: a.targetName ?? '—' })
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <BackHeader fallback="/admin">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading truncate text-lg leading-tight">{t('admin.log.title')}</h1>
          <p className="truncate text-xs text-muted-foreground">{t('admin.log.subtitle')}</p>
        </div>
      </BackHeader>

      {isPending ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : isError ? (
        <EmptyState icon={History} title={t('admin.loadError')} />
      ) : actions.length === 0 ? (
        <EmptyState icon={History} title={t('admin.log.empty')} />
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {actions.map((a) => (
            <li key={a.id} className="px-4 py-2.5 text-sm">
              <p>{describe(a)}</p>
              <p className="text-xs text-muted-foreground">
                {a.adminName || '—'} ·{' '}
                {relativeDay(new Date(a.createdAt), today, lang, { today: t('common.today'), yesterday: t('common.yesterday') })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
