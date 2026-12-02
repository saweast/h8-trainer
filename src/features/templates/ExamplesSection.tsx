import { ChevronLeft, ChevronRight, Dumbbell, Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { exerciseName } from '@/data/exercises'
import { TEMPLATE_EXAMPLES, type ExampleItem, type ExampleProgram } from '@/data/template-examples'
import { currentLanguage } from '@/i18n'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAddExample, useStartFromTemplate } from './api'

/** On the templates page: ready-made programs to copy and adjust. */
export function ExamplesSection() {
  const { t } = useTranslation()
  const [open, setOpen] = useState<ExampleProgram | null>(null)

  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="text-[15px] font-medium">{t('templates.examples.title')}</h2>
        <p className="text-xs text-muted-foreground">{t('templates.examples.hint')}</p>
      </div>
      <ExampleList onPick={setOpen} />
      <Drawer open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DrawerContent className="mx-auto max-h-[92dvh] max-w-md">{open ? <ExampleDetails program={open} /> : null}</DrawerContent>
      </Drawer>
    </section>
  )
}

/** The ready-made programs as a tappable list. */
export function ExampleList({ onPick }: { onPick: (program: ExampleProgram) => void }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <ul className="divide-y rounded-2xl border bg-card">
      {TEMPLATE_EXAMPLES.map((p) => (
        <li key={p.key}>
          <button
            type="button"
            onClick={() => onPick(p)}
            className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50"
          >
            <Dumbbell className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name[lang]}</p>
              <p className="truncate text-xs text-muted-foreground">
                {t(`templates.examples.level.${p.level}`)} · {t('programs.daysCount', { count: p.days.length })}
              </p>
            </div>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

interface ExampleDetailsProps {
  program: ExampleProgram
  /**
   * Set on the start sheet: the main action copies the program and starts its first day right
   * away; a second one only copies it and goes back.
   */
  start?: { athleteId: string | undefined; onStarted: (workoutId: string) => void; onBack: () => void }
}

/** A program's days and exercises, with the action that copies it to the user. */
export function ExampleDetails({ program, start }: ExampleDetailsProps) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const navigate = useNavigate()
  const add = useAddExample()
  const startTemplate = useStartFromTemplate(start?.athleteId)
  const busy = add.isPending || startTemplate.isPending

  const copy = (then: (added: { programId: string; templateIds: string[] }) => void) => {
    if (!isSupabaseConfigured) {
      toast(t('common.needsDatabase'))
      return
    }
    if (busy) return
    add.mutate(
      { program, lang },
      {
        onSuccess: (added) => {
          toast.success(t('templates.examples.added', { name: program.name[lang] }))
          then(added)
        },
        onError: () => toast.error(t('templates.examples.addError')),
      },
    )
  }

  const addAndOpen = () => copy(({ programId }) => navigate(`/programs/${programId}`))

  const addAndStart = () => {
    if (!start?.athleteId) return
    const { onStarted } = start
    copy(({ programId, templateIds }) =>
      startTemplate.mutate(
        { templateId: templateIds[0], programId },
        { onSuccess: onStarted, onError: () => toast.error(t('templates.startError')) },
      ),
    )
  }

  const addOnly = () => copy(() => start?.onBack())

  return (
    <>
      <DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
        {start ? (
          <Button variant="ghost" size="touch" className="-ml-3 self-start" onClick={start.onBack}>
            <ChevronLeft aria-hidden />
            {t('common.back')}
          </Button>
        ) : null}
        <DrawerTitle className="font-heading text-lg">{program.name[lang]}</DrawerTitle>
        <DrawerDescription>{program.description[lang]}</DrawerDescription>
      </DrawerHeader>
      <div className="flex flex-col gap-4 overflow-y-auto px-4">
        {program.days.map((day) => (
          <section key={day.name.en} className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">{day.name[lang]}</h3>
            <ol className="divide-y rounded-2xl border bg-card">
              {day.items.map((it, i) => (
                <li key={`${it.slug}-${i}`} className="flex items-baseline gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{exerciseName({ slug: it.slug, name: it.slug }, lang)}</p>
                    {it.note || it.superset ? (
                      <p className="text-xs text-muted-foreground">
                        {[it.superset ? t('superset.title') : null, it.note?.[lang]].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </div>
                  <p className="tabular shrink-0 text-xs text-muted-foreground">
                    {setsLine(it)} · {t('templates.restShort', { s: it.restS })}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ))}
        <p className="text-xs text-muted-foreground">{t('templates.examples.weightsHint')}</p>
      </div>
      <div className="flex flex-col gap-2 px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {start ? (
          <>
            <Button size="xl" className="w-full" onClick={addAndStart} disabled={busy}>
              <Play aria-hidden />
              {t('templates.examples.startDay', { day: program.days[0].name[lang] })}
            </Button>
            <Button variant="ghost" size="touch" className="w-full" onClick={addOnly} disabled={busy}>
              <Plus aria-hidden />
              {t('templates.examples.addOnly')}
            </Button>
          </>
        ) : (
          <Button size="xl" className="w-full" onClick={addAndOpen} disabled={busy}>
            <Plus aria-hidden />
            {t('templates.examples.add')}
          </Button>
        )}
      </div>
    </>
  )
}

function setsLine({ sets, reps: [min, max] }: ExampleItem): string {
  return `${sets} × ${min === max ? min : `${min}–${max}`}`
}
