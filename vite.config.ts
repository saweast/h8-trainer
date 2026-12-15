import { createHash } from 'node:crypto'
import { cpSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { configDefaults } from 'vitest/config'
import { siteHeaders } from './scripts/site-headers.mjs'
import { stagingSiteProblems } from './scripts/staging-guard.mjs'

/** Emits _headers: the response headers Cloudflare adds to every file (scripts/site-headers.mjs). */
function responseHeaders(): Plugin {
  let source = ''
  return {
    name: 'h8-response-headers',
    apply: 'build',
    configResolved(config) {
      source = siteHeaders({ supabaseUrl: config.env.VITE_SUPABASE_URL, staging: config.mode === 'staging' })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source })
    },
  }
}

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
      const text = (file: string) => {
        const asset = bundle[file]
        return asset?.type === 'asset' ? String(asset.source) : ''
      }
      // _headers is an instruction for Cloudflare, not a file of the site: asking for it returns index.html,
      // and the worker refuses to install with a page in place of a file.
      const urls = [...new Set([...files, ...publicFiles])].filter((f) => f !== '_headers').map((f) => `/${f}`).sort()
      // Phones open the saved index.html with the headers it was saved with, so new headers are a new version too.
      const version = createHash('sha256')
        .update(urls.join('\n'))
        .update(text('index.html'))
        .update(text('_headers'))
        .digest('hex')
        .slice(0, 12)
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
  // Served from the root of h8-trainer.com.
  base: '/',
  plugins: [react(), tailwindcss(), responseHeaders(), offlineShell(), stagingSite()],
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
