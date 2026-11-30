import { format } from 'date-fns'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Line, LineChart, Rectangle, XAxis, YAxis, type BarShapeProps } from 'recharts'
import { SegmentedControl } from '@/components/common/SegmentedControl'
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart'
import { currentLanguage } from '@/i18n'
import { bucketWorkouts, parseDay, type ActiveWindow, type ActivityDay, type WorkoutBucket } from '@/lib/adminSeries'
import { dateLocale } from '@/lib/dates'

// Chart conventions (see TrendChart): 2px lines, ≥8px dots with a surface ring, hairline solid grid,
// bars ≤24px with a 4px rounded top and a 2px surface gap between stacked segments, text in text
// tokens (never the series colour), a legend for 2+ series and a table view for every chart.

const AXIS_TICK = { fill: 'var(--muted-foreground)', fontSize: 11 }
/** Dots only while they can be told apart; long daily lines get the hover dot alone. */
const MAX_DOTTED_POINTS = 14

function useDayLabel() {
  const lang = currentLanguage()
  return (day: string) => format(parseDay(day), 'd MMM', { locale: dateLocale(lang) })
}

function useNumber() {
  const lang = currentLanguage()
  const formatter = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'uk-UA')
  return (value: number) => formatter.format(value)
}

// Pieces -------------------------------------------------------------------------------------

interface LegendItem {
  key: string
  label: string
  shape: 'line' | 'square'
}

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={item.shape === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[3px]'}
            style={{ background: `var(--color-${item.key})` }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

interface TableView {
  columns: string[]
  rows: (string | number)[][]
}

function ChartTable({ table }: { table: TableView }) {
  const { t } = useTranslation()
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
        {t('admin.overview.showTable')}
      </summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-lg border">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-card text-muted-foreground">
            <tr>
              {table.columns.map((c, i) => (
                <th key={c} scope="col" className={i === 0 ? 'px-2 py-1.5 font-medium' : 'px-2 py-1.5 text-right font-medium'}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular">
            {table.rows.map((row) => (
              <tr key={String(row[0])} className="border-t">
                {row.map((cell, i) => (
                  <td key={i} className={i === 0 ? 'px-2 py-1' : 'px-2 py-1 text-right'}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function ChartCard({
  title,
  subtitle,
  config,
  legend,
  controls,
  note,
  table,
  children,
}: {
  title: string
  subtitle?: string
  config: ChartConfig
  legend?: LegendItem[]
  controls?: ReactNode
  note?: string | null
  table: TableView
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="text-[15px] font-medium">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      {controls}
      {/* The legend reads its swatch colours from the chart's CSS variables. */}
      <div data-chart-legend style={cssVars(config)} className="flex flex-col gap-3">
        {legend ? <Legend items={legend} /> : null}
        {children}
      </div>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      <ChartTable table={table} />
    </section>
  )
}

function cssVars(config: ChartConfig): CSSProperties {
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => [`--color-${key}`, 'color' in value ? value.color : undefined]),
  ) as CSSProperties
}

function TooltipBox({ title, lines }: { title: string; lines: { key: string; label: string; value: string; shape: 'line' | 'square' }[] }) {
  return (
    <div className="rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-md">
      <p className="mb-1 text-muted-foreground">{title}</p>
      {lines.map((l) => (
        <p key={l.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={l.shape === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[3px]'}
            style={{ background: `var(--color-${l.key})` }}
          />
          <span className="tabular font-medium text-foreground">{l.value}</span>
          <span className="text-muted-foreground">{l.label}</span>
        </p>
      ))}
    </div>
  )
}

// Users ---------------------------------------------------------------------------------------

/** Registered users over time; the tooltip adds that day's sign-ups. */
export function UsersChart({ days }: { days: ActivityDay[] }) {
  const { t } = useTranslation()
  const dayLabel = useDayLabel()
  const num = useNumber()
  const config = { total: { label: t('admin.overview.usersTotal'), color: 'var(--chart-1)' } } satisfies ChartConfig
  const data = days.map((d) => ({ day: d.day, label: dayLabel(d.day), total: d.usersTotal, added: d.usersNew }))
  const dotted = data.length <= MAX_DOTTED_POINTS

  return (
    <ChartCard
      title={t('admin.overview.usersChart')}
      subtitle={t('admin.overview.usersChartHint')}
      config={config}
      table={{
        columns: [t('admin.overview.colDate'), t('admin.overview.usersTotal'), t('admin.overview.usersNew')],
        rows: [...data].reverse().map((d) => [d.label, num(d.total), num(d.added)]),
      }}
    >
      <ChartContainer config={config} className="aspect-auto h-48 w-full">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tick={AXIS_TICK} />
          <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} domain={['auto', 'auto']} tick={AXIS_TICK} />
          <ChartTooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined
              if (!active || !p) return null
              return (
                <TooltipBox
                  title={p.label}
                  lines={[
                    { key: 'total', label: t('admin.overview.usersTotal'), value: num(p.total), shape: 'line' },
                    ...(p.added
                      ? [{ key: 'total', label: t('admin.overview.usersNew'), value: `+${num(p.added)}`, shape: 'line' as const }]
                      : []),
                  ]}
                />
              )
            }}
          />
          <Line
            dataKey="total"
            type="monotone"
            stroke="var(--color-total)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            dot={dotted ? { r: 4, fill: 'var(--color-total)', stroke: 'var(--card)', strokeWidth: 2 } : false}
            activeDot={{ r: 6, fill: 'var(--color-total)', stroke: 'var(--card)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </ChartCard>
  )
}

// Active users --------------------------------------------------------------------------------

/**
 * Two lines: users who trained and users who opened the app, per day / 7 days / 30 days.
 * `defaultSpan` picks the starting window (daily counts get noisy over long periods).
 */
export function ActiveUsersChart({
  days,
  trackingSince,
  defaultSpan = 'd',
}: {
  days: ActivityDay[]
  trackingSince: string | null
  defaultSpan?: ActiveWindow
}) {
  const { t } = useTranslation()
  const dayLabel = useDayLabel()
  const num = useNumber()
  const [span, setSpan] = useState<ActiveWindow>(defaultSpan)
  const config = {
    trained: { label: t('admin.overview.trained'), color: 'var(--chart-1)' },
    opened: { label: t('admin.overview.opened'), color: 'var(--chart-2)' },
  } satisfies ChartConfig
  const data = days.map((d) => ({
    day: d.day,
    label: dayLabel(d.day),
    trained: d.trained[span],
    opened: d.opened[span],
  }))
  const dotted = data.length <= MAX_DOTTED_POINTS
  const firstDay = days[0]?.day
  const note = !trackingSince
    ? t('admin.overview.openedNoData')
    : firstDay && trackingSince > firstDay
      ? t('admin.overview.openedSince', { date: dayLabel(trackingSince) })
      : null
  const windowHint = { d: t('admin.overview.windowDHint'), w: t('admin.overview.windowWHint'), m: t('admin.overview.windowMHint') }[span]
  const lineProps = (key: 'trained' | 'opened') => ({
    dataKey: key,
    type: 'monotone' as const,
    stroke: `var(--color-${key})`,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    dot: dotted ? { r: 4, fill: `var(--color-${key})`, stroke: 'var(--card)', strokeWidth: 2 } : false,
    activeDot: { r: 6, fill: `var(--color-${key})`, stroke: 'var(--card)', strokeWidth: 2 },
    connectNulls: false,
    isAnimationActive: false,
  })

  return (
    <ChartCard
      title={t('admin.overview.activeChart')}
      subtitle={windowHint}
      config={config}
      legend={[
        { key: 'trained', label: t('admin.overview.trained'), shape: 'line' },
        { key: 'opened', label: t('admin.overview.opened'), shape: 'line' },
      ]}
      controls={
        <SegmentedControl
          value={span}
          onChange={setSpan}
          ariaLabel={t('admin.overview.activeWindow')}
          options={[
            { value: 'd', label: t('admin.overview.windowD') },
            { value: 'w', label: t('admin.overview.windowW') },
            { value: 'm', label: t('admin.overview.windowM') },
          ]}
        />
      }
      note={note}
      table={{
        columns: [t('admin.overview.colDate'), t('admin.overview.trained'), t('admin.overview.opened')],
        rows: [...data].reverse().map((d) => [d.label, num(d.trained), d.opened === null ? '—' : num(d.opened)]),
      }}
    >
      <ChartContainer config={config} className="aspect-auto h-48 w-full">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tick={AXIS_TICK} />
          <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} domain={[0, 'auto']} tick={AXIS_TICK} />
          <ChartTooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined
              if (!active || !p) return null
              return (
                <TooltipBox
                  title={p.label}
                  lines={[
                    { key: 'trained', label: t('admin.overview.trained'), value: num(p.trained), shape: 'line' },
                    {
                      key: 'opened',
                      label: t('admin.overview.opened'),
                      value: p.opened === null ? '—' : num(p.opened),
                      shape: 'line',
                    },
                  ]}
                />
              )
            }}
          />
          <Line {...lineProps('trained')} />
          <Line {...lineProps('opened')} />
        </LineChart>
      </ChartContainer>
    </ChartCard>
  )
}

// Workouts ------------------------------------------------------------------------------------

type WorkoutDatum = WorkoutBucket & { label: string; range: string }

/** Top-rounded bar segment; the "self" segment is the top one whenever no trainer session sits on it. */
function segmentShape(isTop: (d: WorkoutDatum) => boolean) {
  return function Segment(props: BarShapeProps) {
    const datum = props.payload as WorkoutDatum
    return <Rectangle {...props} radius={isTop(datum) ? [4, 4, 0, 0] : 0} stroke="var(--card)" strokeWidth={2} />
  }
}

const selfShape = segmentShape((d) => d.withTrainer === 0)
const trainerShape = segmentShape(() => true)

/** Finished workouts per day or week, stacked: on their own vs with a trainer. */
export function WorkoutsChart({ days, bucket }: { days: ActivityDay[]; bucket: 'day' | 'week' }) {
  const { t } = useTranslation()
  const dayLabel = useDayLabel()
  const num = useNumber()
  const config = {
    self: { label: t('admin.overview.workoutsSelf'), color: 'var(--chart-1)' },
    withTrainer: { label: t('admin.overview.workoutsWithTrainer'), color: 'var(--chart-2)' },
  } satisfies ChartConfig
  const data: WorkoutDatum[] = bucketWorkouts(days, bucket).map((b) => ({
    ...b,
    label: dayLabel(b.start),
    range: b.start === b.end ? dayLabel(b.start) : `${dayLabel(b.start)} – ${dayLabel(b.end)}`,
  }))

  return (
    <ChartCard
      title={t('admin.overview.workoutsChart')}
      subtitle={bucket === 'day' ? t('admin.overview.perDay') : t('admin.overview.perWeek')}
      config={config}
      legend={[
        { key: 'self', label: t('admin.overview.workoutsSelf'), shape: 'square' },
        { key: 'withTrainer', label: t('admin.overview.workoutsWithTrainer'), shape: 'square' },
      ]}
      table={{
        columns: [
          bucket === 'day' ? t('admin.overview.colDate') : t('admin.overview.colWeek'),
          t('admin.overview.workoutsSelf'),
          t('admin.overview.workoutsWithTrainer'),
        ],
        rows: [...data].reverse().map((d) => [d.range, num(d.self), num(d.withTrainer)]),
      }}
    >
      <ChartContainer config={config} className="aspect-auto h-48 w-full">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%" accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} tick={AXIS_TICK} />
          <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} tick={AXIS_TICK} />
          <ChartTooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as WorkoutDatum | undefined
              if (!active || !p) return null
              return (
                <TooltipBox
                  title={p.range}
                  lines={[
                    { key: 'self', label: t('admin.overview.workoutsSelf'), value: num(p.self), shape: 'square' },
                    { key: 'withTrainer', label: t('admin.overview.workoutsWithTrainer'), value: num(p.withTrainer), shape: 'square' },
                  ]}
                />
              )
            }}
          />
          <Bar dataKey="self" stackId="w" fill="var(--color-self)" maxBarSize={24} shape={selfShape} isAnimationActive={false} />
          <Bar
            dataKey="withTrainer"
            stackId="w"
            fill="var(--color-withTrainer)"
            maxBarSize={24}
            shape={trainerShape}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
    </ChartCard>
  )
}
