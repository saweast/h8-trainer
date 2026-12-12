import { createHash } from 'node:crypto'
import { cpSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { configDefaults } from 'vitest/config'
import { stagingSiteProblems } from './scripts/staging-guard.mjs'

/**
 * Emits sw.js (sw/service-worker.js) with the list of this build's files, so the app opens in the
 * gym without signal. Exercise photos are left out (cached as they are viewed), and so are the
 * .woff fallbacks of the fonts.
 */
function offlineShell(): Plugin {
  return {
    name: 'h8-offline-shell',
    apply: 'build',
    // After Vite's own plugins, so index.html is already in the bundle.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.woff'))
      const publicFiles = readdirSync(path.resolve(import.meta.dirname, 'public'), { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => path.relative(path.resolve(import.meta.dirname, 'public'), path.join(d.parentPath, d.name)))
        .filter((f) => !f.startsWith('exercise-photos'))
      if (!files.includes('index.html')) this.error('offline shell: index.html missing from the bundle')
      const urls = [...new Set([...files, ...publicFiles])].map((f) => `/${f}`).sort()
      const html = bundle['index.html']
      const indexSource = html?.type === 'asset' ? String(html.source) : ''
      const version = createHash('sha256').update(urls.join('\n')).update(indexSource).digest('hex').slice(0, 12)
      const source = readFileSync(path.resolve(import.meta.dirname, 'sw/service-worker.js'), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source:
          `self.__H8_VERSION__ = ${JSON.stringify(version)}\n` +
          `self.__H8_PRECACHE__ = ${JSON.stringify(urls)}\n` +
          source,
      })
    },
  }
}

/**
 * `vite build --mode staging`: stops if the build would talk to the production database (Vite also
 * reads .env.local here), then gives the test site its own title, icon and manifest from staging/.
 */
function stagingSite(): Plugin {
  let outDir = ''
  return {
    name: 'h8-staging-site',
    apply: (_config, { command, mode }) => command === 'build' && mode === 'staging',
    configResolved(config) {
      const problems = stagingSiteProblems({
        url: config.env.VITE_SUPABASE_URL,
        anonKey: config.env.VITE_SUPABASE_ANON_KEY,
      })
      if (problems.length) throw new Error(`staging build: ${problems.join('; ')}`)
      outDir = path.resolve(config.root, config.build.outDir)
    },
    transformIndexHtml: (html) => html.replace(/<title>.*<\/title>/, '<title>h8 staging</title>'),
    writeBundle() {
      cpSync(path.resolve(import.meta.dirname, 'staging'), outDir, { recursive: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Served from the root of h8-trainer.com (GitHub Pages custom domain).
  base: '/',
  plugins: [react(), tailwindcss(), offlineShell(), stagingSite()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Playwright specs (npm run test:e2e) need a browser and a dev server, not jsdom.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
