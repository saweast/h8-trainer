import { describe, expect, it } from 'vitest'
import {
  NO_FILTERS,
  activeFilterCount,
  defaultPeriod,
  groupLabel,
  metricFor,
  needsBodyWeight,
  weightClass,
  weightClassLabel,
  weightClasses,
} from './leaderboard'

describe('weight classes', () => {
  it('uses IPF classes by sex and 10 kg steps without one (same as the SQL)', () => {
    expect(weightClass('male', 82)).toBe('m83')
    expect(weightClass('male', 83)).toBe('m83')
    expect(weightClass('male', 130)).toBe('m120+')
    expect(weightClass('female', 60)).toBe('f63')
    expect(weightClass('female', 90)).toBe('f84+')
    expect(weightClass(null, 82)).toBe('w80')
    expect(weightClass(null, 45)).toBe('w<50')
    expect(weightClass(null, 125)).toBe('w120+')
  })

  it('lists every class a sex can fall into', () => {
    expect(weightClasses('male')).toHaveLength(8)
    expect(weightClasses('female')[0]).toBe('f47')
    expect(weightClasses(null)).toEqual(['w<50', 'w50', 'w60', 'w70', 'w80', 'w90', 'w100', 'w110', 'w120+'])
    for (const kg of [40, 55, 74.5, 99, 121]) {
      expect(weightClasses('male')).toContain(weightClass('male', kg))
      expect(weightClasses(null)).toContain(weightClass(null, kg))
    }
  })

  it('reads classes and groups like people say them', () => {
    expect(weightClassLabel('m74')).toBe('−74')
    expect(weightClassLabel('f84+')).toBe('84+')
    expect(weightClassLabel('w70')).toBe('70–79')
    expect(weightClassLabel('w<50')).toBe('<50')
    expect(groupLabel('h165')).toBe('165–174')
    expect(groupLabel('h185+')).toBe('185+')
    expect(groupLabel('a25')).toBe('25–34')
    expect(groupLabel('a<18')).toBe('<18')
  })
})

describe('board choices', () => {
  it('counts narrowing filters, not the scope', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...NO_FILTERS, scope: 'trainer', sex: 'female', age: 'a25' })).toBe(2)
  })

  it('picks the metric and default period per board', () => {
    expect(metricFor('strength', 'relative')).toBe('relative')
    expect(metricFor('volume', 'e1rm')).toBe('volume')
    expect(defaultPeriod('strength')).toBe('all')
    expect(defaultPeriod('workouts')).toBe('month')
  })

  it('knows which boards need a weigh-in', () => {
    expect(needsBodyWeight('relative', NO_FILTERS)).toBe(true)
    expect(needsBodyWeight('e1rm', { ...NO_FILTERS, weightClass: 'm83' })).toBe(true)
    expect(needsBodyWeight('e1rm', NO_FILTERS)).toBe(false)
    expect(needsBodyWeight('volume', { ...NO_FILTERS, sex: 'male' })).toBe(false)
  })
})
