import { ChevronRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Chip } from '@/components/common/Chip'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { parseAboutMe, type AboutMe, type Sex } from '@/lib/aboutMe'
import { useAboutMe, useSaveAboutMe } from './api'

/** Sex, height and birth year: optional, seen by the person and their linked trainer. */
export function AboutMeCard({ userId, athleteId }: { userId: string | undefined; athleteId: string | undefined }) {
  const { data } = useAboutMe(userId)
  if (!data) return null
  return <AboutMeForm key={JSON.stringify(data)} saved={data} userId={userId} athleteId={athleteId} />
}

function AboutMeForm({ saved, userId, athleteId }: { saved: AboutMe; userId: string | undefined; athleteId: string | undefined }) {
  const { t } = useTranslation()
  const save = useSaveAboutMe(userId, athleteId)
  const [sex, setSex] = useState<Sex | null>(saved.sex)
  const [height, setHeight] = useState(saved.heightCm?.toString() ?? '')
  const [year, setYear] = useState(saved.birthYear?.toString() ?? '')
  const [currentYear] = useState(() => new Date().getFullYear())

  const parsed = parseAboutMe({ sex, height, year }, currentYear)
  const dirty =
    parsed.ok && (parsed.value.sex !== saved.sex || parsed.value.heightCm !== saved.heightCm || parsed.value.birthYear !== saved.birthYear)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!parsed.ok) return
    save.mutate(parsed.value, {
      onSuccess: () => toast.success(t('aboutMe.saved')),
      onError: () => toast.error(t('profile.saveError')),
    })
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium text-muted-foreground">{t('aboutMe.title')}</h2>
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <p className="text-xs text-muted-foreground">{t('aboutMe.hint')}</p>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t('aboutMe.sex')}</span>
          <div className="flex gap-2" role="group" aria-label={t('aboutMe.sex')}>
            {(['female', 'male'] as const).map((value) => (
              <Chip
                key={value}
                active={sex === value}
                onClick={() => setSex(sex === value ? null : value)}
              >
                {t(`aboutMe.${value}`)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="about-height">{t('aboutMe.height')}</Label>
            <Input
              id="about-height"
              inputMode="numeric"
              placeholder="175"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              aria-invalid={!parsed.ok && parsed.field === 'height'}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="about-year">{t('aboutMe.birthYear')}</Label>
            <Input
              id="about-year"
              inputMode="numeric"
              placeholder="1995"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              aria-invalid={!parsed.ok && parsed.field === 'year'}
            />
          </div>
        </div>
        {!parsed.ok ? <p className="text-xs text-[var(--danger-text)]">{t(`aboutMe.invalid.${parsed.field}`)}</p> : null}
        <Link to="/body" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          {t('aboutMe.weightHint')}
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
        {dirty ? (
          <Button type="submit" size="touch" disabled={save.isPending}>
            {t('common.save')}
          </Button>
        ) : null}
      </form>
    </section>
  )
}
