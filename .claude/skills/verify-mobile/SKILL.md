---
name: verify-mobile
description: Check an h8-trainer UI change in the built-in browser at phone size (375x812) - start the right dev server from .claude/launch.json, walk the changed screens in dark theme and each language, watch the console, and share a screenshot as proof. Use after any visible change, and for keyboard, drawer, scroll or offline fixes.
argument-hint: "[screens or flow to check]"
---

# Verify on a phone-sized screen

The app is used on phones in the gym. A change is done only when it works at 375 px wide.

## 1. Pick the server (`.claude/launch.json`, start with `preview_start {name}`)

| Name | Port | Backend | Use for |
| --- | --- | --- | --- |
| `h8-trainer-demo` | 5174 | none, in-app demo data | layout and UI-only changes (default) |
| `h8-trainer-local` | 5175 | local Docker Supabase (`npm run demo:up` + `demo:seed`) | flows that need real data, roles, RLS |
| `h8-trainer` | 5173 | the real project from `.env.local` | only if the user asks; the user signs in in the pane themself, never type credentials |

Demo users for the local server (`*@demo.h8`) are created by `scripts/demo/seed.mjs`.

## 2. Set up the viewport

- `resize_window` with preset `mobile` (375 × 812), then reload.
- Theme is dark by default (`localStorage['h8.theme']`). Check light too if colours changed.
- Language: `localStorage.setItem('h8.lang', 'en' | 'ru' | 'uk')` and reload. Look for overflowing or
  cut-off text in the longest language (often uk/ru).

## 3. Walk the change

- Use `read_page` / `find` for structure and text, `computer` clicks to drive it, screenshots for layout.
- Check: nothing hidden behind the bottom nav or the safe area, sticky headers stay put, drawers open
  and close, the screen opens at the top (`ScrollToTop`), back/forward keep their place.
- Keyboard: the browser cannot show the iOS keyboard. For keyboard work rely on the tests around
  `src/lib/useKeyboardViewport.ts` and `src/components/ui/drawer.tsx` (`keyboardFill`), and check that the
  focused field and the main action are in view in a short viewport (e.g. `resize_window` 375 × 450).
- `read_console_messages` with `onlyErrors`: there should be none.

## 4. Offline (only when the change touches caching, the service worker or workout writes)

The service worker exists only in production builds:

```bash
npm run build && npm run preview
```

Open the preview, load the screens once, then reload with the network off (DevTools in the pane, or ask the
user). Cached screens and queued workout writes must survive the reload. Unit tests for this live next to
`src/lib/queryClient.ts` and `src/features/workout/writes.ts`.

## 5. Proof

Take a final screenshot of the changed screen at 375 px and include it in the report. Reset the viewport
with preset `desktop` when done. Report anything you could not check (keyboard on a real iPhone,
push to the real backend) instead of claiming it works.
