/** A small lime pill with a count, e.g. pending requests on a link. */
export function CountBadge({ count }: { count: number }) {
  return (
    <span className="tabular min-w-5 shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-center text-[11px] font-semibold text-primary-foreground">
      {count > 99 ? '99+' : count}
    </span>
  )
}
