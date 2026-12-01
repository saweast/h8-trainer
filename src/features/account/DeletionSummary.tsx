import { useTranslation } from 'react-i18next'
import type { DeletionPreview } from './api'

type Key = keyof DeletionPreview

const GONE: Key[] = ['workouts', 'measurements', 'packages', 'templates', 'programs', 'plans', 'custom_exercises', 'offline_clients', 'offline_client_workouts', 'packages_sold']
const OTHERS: Key[] = ['clients_with_account', 'exercises_copied']

/** What deleting an account removes, and what it means for other people; zero lines are left out. */
export function DeletionSummary({ preview }: { preview: DeletionPreview }) {
  const { t } = useTranslation()
  const gone = GONE.filter((k) => Number(preview[k]) > 0)
  const others = OTHERS.filter((k) => Number(preview[k]) > 0)
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">{t('account.willDelete')}</p>
        {gone.length === 0 ? (
          <p className="text-muted-foreground">{t('account.onlyProfile')}</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {gone.map((k) => (
              <li key={k} className="flex justify-between gap-3 px-3 py-2">
                <span>{t(`account.preview_${k}`)}</span>
                <span className="tabular font-medium">{preview[k]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {others.length ? (
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">{t('account.othersAffected')}</p>
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {others.map((k) => (
              <li key={k}>{t(`account.preview_${k}`, { count: Number(preview[k]) })}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
