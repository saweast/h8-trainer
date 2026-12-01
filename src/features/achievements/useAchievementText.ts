import { useTranslation } from 'react-i18next'
import { currentLanguage } from '@/i18n'
import { displayAmount, goalFor, levelOf, type Achievement } from '@/lib/achievements'

/** Localised texts of an achievement: name, how to earn a threshold, level names. */
export function useAchievementText() {
  const { t, i18n } = useTranslation()
  const lang = currentLanguage()
  const number = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-US', { maximumFractionDigits: 1 })

  const amount = (a: Achievement, raw: number) => {
    const shown = displayAmount(a.id, raw)
    return { count: shown, n: number.format(shown) }
  }

  return {
    name: (a: Achievement) => t(`achievements.items.${a.id}.name`),
    /** How to earn `threshold` (default: the next level, or the top one when complete). */
    howTo: (a: Achievement, threshold = goalFor(a)) => t(`achievements.items.${a.id}.desc`, amount(a, threshold)),
    /** A named level ("Слон"), if this achievement names them. */
    levelName: (a: Achievement, tier: number) => {
      const named = `achievements.items.${a.id}.levels.${tier}`
      return i18n.exists(named) ? t(named) : t(`achievements.levels.${levelOf(tier, a.tiers.length)}`)
    },
    amount: (a: Achievement, raw: number) => amount(a, raw).n,
  }
}
