import type { Page } from '@playwright/test'
import { expect, t, test } from './fixtures'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true })
const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

test.describe('signed out', () => {
  test.use({ demo: false })

  test('opens the demo from the login screen and lands on home', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)

    await page.getByRole('button', { name: t('login.demoEnter') }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(heading(page, t('home.title'))).toBeVisible()
    await expect(page.getByText(t('profile.demo'), { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: t('home.start') })).toBeVisible()
    await expect(tab(page, t('nav.home'))).toHaveAttribute('aria-current', 'page')
  })
})

test('bottom-nav tabs open their screens at the top', async ({ page }) => {
  await page.goto('/')
  await expect(heading(page, t('home.title'))).toBeVisible()

  const tabs = [
    { label: t('nav.history'), path: '/history', title: t('history.title') },
    { label: t('nav.exercises'), path: '/exercises', title: t('exercises.title') },
    { label: t('nav.progress'), path: '/progress', title: t('progress.title') },
    { label: t('nav.profile'), path: '/profile', title: t('profile.title') },
    { label: t('nav.home'), path: '/', title: t('home.title') },
  ]
  for (const { label, path, title } of tabs) {
    // Leave the current screen scrolled down, as after reading a long list in the gym.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))

    await tab(page, label).click()

    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(heading(page, title)).toBeVisible()
    await expect(tab(page, label)).toHaveAttribute('aria-current', 'page')
    await expect.poll(() => scrollY(page), { message: `${path} should open at the top` }).toBe(0)
  }

  // The check above can pass by accident: a short screen clamps the old offset to 0. Only a long
  // screen opened from a scrolled one shows whether ScrollToTop works. In demo mode the exercises
  // list is the long one, and templates is the scrollable screen that has the bottom nav.
  await page.goto('/templates')
  await expect(heading(page, t('templates.title'))).toBeVisible()
  const toBottom = () =>
    page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight)
      return window.scrollY
    })
  await expect.poll(toBottom, { message: 'templates should scroll at phone size, or this check proves nothing' }).toBeGreaterThan(0)
  const offset = await scrollY(page)
  await tab(page, t('nav.exercises')).click()
  await expect(heading(page, t('exercises.title'))).toBeVisible()
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  expect(maxScroll, 'the exercises list should be long enough to keep the old offset').toBeGreaterThan(offset)
  await expect.poll(() => scrollY(page), { message: '/exercises should open at the top' }).toBe(0)
})

test('exercises list filters by search', async ({ page }) => {
  await page.goto('/exercises')
  await expect(heading(page, t('exercises.title'))).toBeVisible()
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows.first()).toBeVisible()
  const total = await rows.count()
  expect(total).toBeGreaterThan(20)

  // Names match in every language: an English query finds the Ukrainian names on screen.
  const search = page.getByRole('searchbox', { name: t('exercises.search') })
  await search.fill('bench press')
  await expect.poll(() => rows.count()).toBeLessThan(total)
  expect(await rows.count()).toBeGreaterThan(0)
  for (const text of await rows.allInnerTexts()) expect(text).toMatch(/жим/i)

  await search.fill('zzzz')
  await expect(page.getByText(t('exercises.noResults'))).toBeVisible()
  await expect(rows).toHaveCount(0)

  await search.fill('')
  await expect(rows).toHaveCount(total)
})

test('start-workout drawer opens and closes', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('button', { name: t('home.start') })
  const sheet = page.getByRole('dialog', { name: t('start.title') })

  await start.click()
  await expect(sheet).toBeVisible()
  await expect(sheet.getByText(t('start.description'))).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  // On a phone the sheet is dismissed by tapping the dimmed page above it.
  await start.click()
  await expect(sheet).toBeVisible()
  await page.touchscreen.tap(187, 40)
  await expect(sheet).toBeHidden()
})

test('language from localStorage switches the UI text', async ({ page }) => {
  await page.goto('/')
  await expect(heading(page, t('home.title'))).toBeVisible()
  await expect(tab(page, t('nav.home'))).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk')

  for (const lang of ['en', 'ru'] as const) {
    await page.evaluate((value) => window.localStorage.setItem('h8.lang', value), lang)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(heading(page, t('home.title', lang))).toBeVisible()
    await expect(tab(page, t('nav.home', lang))).toBeVisible()
    await expect(tab(page, t('nav.exercises', lang))).toBeVisible()
  }
})
