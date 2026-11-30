// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { EQUIPMENT, MUSCLE_GROUPS } from '../src/data/exercises'
import { catalogDefaults } from '../src/lib/exerciseMatch'
import { defaultsFor } from './gen-exercise-seed.mjs'

// The admin page writes SQL for new catalog exercises; its defaults must match the seed script's.
describe('catalogDefaults', () => {
  it('uses the same weight step and rest as the seed script', () => {
    for (const muscle of MUSCLE_GROUPS) {
      for (const equipment of EQUIPMENT) {
        expect(catalogDefaults({ muscle, equipment })).toEqual(defaultsFor({ muscle, equipment }))
      }
    }
  })
})
