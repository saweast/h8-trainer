import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Cake,
  CalendarCheck,
  CalendarDays,
  CircleDot,
  CircleHelp,
  ClipboardCheck,
  Clock12,
  Compass,
  Crown,
  Disc,
  Disc2,
  Disc3,
  Dumbbell,
  Flag,
  Flame,
  Footprints,
  GraduationCap,
  Grid3x3,
  Medal,
  Moon,
  Mountain,
  PartyPopper,
  PersonStanding,
  Repeat,
  RotateCcw,
  Scale,
  Sparkles,
  SquarePen,
  Sunrise,
  TreePine,
  Trophy,
  UserCheck,
  Users,
  Weight,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { Level } from '@/lib/achievements'
import { cn } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  first_workout: Footprints,
  first_pr: Trophy,
  profile_complete: UserCheck,
  custom_exercise: SquarePen,
  workouts: Dumbbell,
  weekly_streak: Flame,
  perfect_week: CalendarCheck,
  perfect_month: CalendarDays,
  comeback: RotateCcw,
  anniversary: Cake,
  volume_total: Weight,
  volume_workout: Mountain,
  reps_total: Repeat,
  prs: Medal,
  pr_month: Zap,
  pr_spree: Sparkles,
  plates_bench: Disc,
  plates_squat: Disc2,
  plates_deadlift: Disc3,
  bodyweight: Scale,
  sbd_total: Crown,
  pull_ups: ArrowUpFromLine,
  push_ups: ArrowDownToLine,
  explorer: Compass,
  full_body: PersonStanding,
  leg_day: Activity,
  early_bird: Sunrise,
  night_owl: Moon,
  weekend: PartyPopper,
  group_workout: Users,
  plan_discipline: ClipboardCheck,
  mentor: GraduationCap,
  new_year: TreePine,
  independence_day: Flag,
  ten_by_ten: Grid3x3,
  midnight: Clock12,
}

const LEVEL_CLASSES: Record<Level, string> = {
  bronze: 'bg-level-bronze-muted text-level-bronze ring-level-bronze/50',
  silver: 'bg-level-silver-muted text-level-silver ring-level-silver/50',
  gold: 'bg-level-gold-muted text-level-gold ring-level-gold/50',
  platinum: 'bg-level-platinum-muted text-level-platinum ring-level-platinum/50',
  diamond: 'bg-level-diamond-muted text-level-diamond ring-level-diamond/50',
}

interface AchievementIconProps {
  id: string
  /** null = not earned yet (grey). */
  level: Level | null
  /** A hidden achievement not earned yet shows a question mark. */
  secret?: boolean
  className?: string
}

export function AchievementIcon({ id, level, secret, className }: AchievementIconProps) {
  const Icon = secret ? CircleHelp : (ICONS[id] ?? (level ? Award : CircleDot))
  return (
    <span
      className={cn(
        'inline-flex size-12 shrink-0 items-center justify-center rounded-full ring-2',
        level ? LEVEL_CLASSES[level] : 'bg-secondary text-muted-foreground/60 ring-transparent',
        className,
      )}
      aria-hidden
    >
      <Icon className="size-[45%]" strokeWidth={2.2} />
    </span>
  )
}
