import type { ReactNode } from 'react'

/**
 * A labelled horizontal bar for ranked lists: one series, one colour, 8px thick, square at the
 * baseline and rounded at the value end. The number sits at the bar's row end in text colour.
 */
export function BarRow({
  label,
  value,
  max,
  valueText,
  sub,
  aside,
}: {
  label: ReactNode
  value: number
  max: number
  valueText: string
  sub?: ReactNode
  /** Extra element after the value (a badge, a delta). */
  aside?: ReactNode
}) {
  const pct = max > 0 ? Math.max((value / max) * 100, value > 0 ? 1.5 : 0) : 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
        <span className="tabular shrink-0 text-sm font-medium">{valueText}</span>
        {aside}
      </div>
      <div className="h-2 w-full" aria-hidden>
        <div className="h-2 rounded-r-[4px] bg-[var(--chart-1)]" style={{ width: `${pct}%` }} />
      </div>
      {sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  )
}
