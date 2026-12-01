import { ExternalLink, Megaphone, TriangleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { isInternalLink } from '@/lib/announcements'
import { cn } from '@/lib/utils'

export interface AnnouncementView {
  title: string
  body: string
  linkUrl: string | null
  linkLabel: string | null
  important: boolean
}

/** One announcement as people see it; also the admin editor's live preview. */
export function AnnouncementCard({ announcement: a, onDismiss }: { announcement: AnnouncementView; onDismiss?: () => void }) {
  const { t } = useTranslation()
  const Icon = a.important ? TriangleAlert : Megaphone
  return (
    <div
      role={a.important ? 'alert' : 'status'}
      className={cn(
        'relative flex gap-3 rounded-2xl border p-4',
        a.important ? 'border-[var(--warning-text)]/30 bg-[var(--warning-muted)]' : 'bg-card',
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', a.important ? 'text-[var(--warning-text)]' : 'text-[var(--lime-text)]')} aria-hidden />
      <div className="min-w-0 flex-1 pr-6">
        <p className={cn('text-sm font-medium', a.important && 'text-[var(--warning-text)]')}>{a.title || '…'}</p>
        {a.body ? <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{a.body}</p> : null}
        {a.linkUrl ? (
          isInternalLink(a.linkUrl) ? (
            <Link to={a.linkUrl} className="mt-2 inline-flex text-sm font-medium underline underline-offset-2">
              {a.linkLabel || a.linkUrl}
            </Link>
          ) : (
            <a
              href={a.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2"
            >
              {a.linkLabel || a.linkUrl}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )
        ) : null}
      </div>
      {onDismiss && !a.important ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('announcements.dismiss')}
          className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  )
}
