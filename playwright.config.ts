import { defineConfig } from '@playwright/test'

// Not 5174: the demo preview from .claude/launch.json may be running there from another checkout, and
// reusing it would test that code instead of this one.
const PORT = 5176
const CI = Boolean(process.env.CI)

/**
 * Phone-size smoke tests against the in-app demo mode: no Supabase env vars, so `supabase` is `null`
 * and the app runs on built-in demo data. Nothing here touches a real backend, which keeps it safe in CI.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // iPhone-sized Chromium: the app is used on phones in the gym. Dark is the app's default theme.
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
        locale: 'uk-UA',
      },
    },
  ],
  webServer: {
    // Like the `h8-trainer-demo` entry in .claude/launch.json. Empty values win over .env.local.
    command: `npx vite --port ${PORT} --strictPort`,
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_GOOGLE_CLIENT_ID: '' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
  },
})
