// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8')
/** Comments stand on their own lines in both files. */
const config = (file: string) => JSON.parse(read(file).replace(/^\s*\/\/.*$/gm, ''))

const staging = config('wrangler.jsonc')
const production = config('wrangler.production.jsonc')
const workflow = (name: string) => read(`.github/workflows/${name}.yml`)

describe('Cloudflare hosting', () => {
  it('keeps staging and production apart', () => {
    expect([staging.name, staging.routes]).toEqual(['h8-trainer-staging', [{ pattern: 'staging.h8-trainer.com', custom_domain: true }]])
    expect([production.name, production.routes]).toEqual(['h8-trainer', [{ pattern: 'h8-trainer.com', custom_domain: true }]])
  })

  it('serves the files in the same way on both', () => {
    expect(production.assets).toEqual(staging.assets)
    expect(production.compatibility_date).toBe(staging.compatibility_date)
  })

  it('publishes production only with its own file, and both with the same wrangler', () => {
    const deploys = (name: string) => workflow(name).match(/wrangler@\S+ deploy.*$/gm)
    const [command] = deploys('staging')!
    expect(command).toMatch(/^wrangler@\d+\.\d+\.\d+ deploy$/)
    expect(deploys('release')).toEqual([`${command} --config wrangler.production.jsonc`])
    expect(deploys('rollback')).toEqual([`${command} --config wrangler.production.jsonc`])
  })
})
