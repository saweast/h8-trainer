import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { exerciseName } from '@/data/exercises'
import { fetchBodyMeasurements } from '@/features/body/api'
import { currentLanguage } from '@/i18n'
import { BODY_METRICS } from '@/lib/body'
import { downloadCsv, toCsv } from '@/lib/csv'
import { BODY_COLUMNS, bodyRows, exportFileName, WORKOUT_COLUMNS, workoutSetRows } from '@/lib/dataExport'
import { supabase } from '@/lib/supabase'
import { fetchExportWorkouts } from './api'

type Kind = 'workouts' | 'body'

/**
 * Downloads one athlete's finished workouts (a row per completed set) or body measurements as CSV.
 * Used by the athlete in their profile and by a trainer for a client.
 */
export function useDataExport({ athleteId, athleteUserId, who }: { athleteId: string | undefined; athleteUserId: string | null; who: string }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<Kind | null>(null)
  const available = Boolean(supabase && athleteId)

  const run = async (kind: Kind) => {
    if (!athleteId || busy) return
    setBusy(kind)
    try {
      const lang = currentLanguage()
      let csv: string
      let rows: number
      if (kind === 'workouts') {
        const data = workoutSetRows(await fetchExportWorkouts(athleteId), {
          athleteUserId,
          exerciseName: (e) => exerciseName(e, lang),
          untitled: t('workout.untitled'),
          loggedBySelf: t('export.loggedBySelf'),
          loggedByTrainer: t('export.loggedByTrainer'),
        })
        rows = data.length
        csv = toCsv(
          WORKOUT_COLUMNS.map((c) => t(`export.col_${c}`)),
          data,
        )
      } else {
        const data = bodyRows(await fetchBodyMeasurements(athleteId))
        rows = data.length
        const metric = Object.fromEntries(BODY_METRICS.map((m) => [m.key, m]))
        csv = toCsv(
          BODY_COLUMNS.map((c) =>
            c === 'date' || c === 'notes' ? t(`export.col_${c === 'date' ? 'date' : 'bodyNotes'}`) : `${t(`body.metrics.${c}`)}, ${t(`export.unit_${metric[c].unit}`)}`,
          ),
          data,
        )
      }
      if (rows === 0) {
        toast(t(kind === 'workouts' ? 'export.noWorkouts' : 'export.noBody'))
        return
      }
      downloadCsv(exportFileName(kind, who, new Date()), csv)
      toast.success(t('export.done', { count: rows }))
    } catch {
      toast.error(t('export.error'))
    } finally {
      setBusy(null)
    }
  }

  return {
    available,
    busy,
    exportWorkouts: () => void run('workouts'),
    exportBody: () => void run('body'),
  }
}
