---
name: demo-video
description: Record h8-trainer demo videos and the HTML guide against a local Docker Supabase, or add a new demo flow.
disable-model-invocation: true
argument-hint: "[flow numbers, e.g. 05 07, or 'new <flow idea>']"
---

# Demo videos

Everything runs against a **local** Supabase in Docker. `scripts/demo/env.mjs` refuses any non-localhost URL;
never point these scripts at production.

## Record

Docker must be running.

```bash
npm run demo:up        # supabase start + writes .env.demo.local
npm run demo:record    # every flow: reset DB, seed, record, cut, caption → demo/videos/*.mp4
npm run demo:record -- 05 07   # only these flows
npm run demo:guide     # demo/guide/index.html from demo/out/*/steps.json
```

`demo:seed` (DB reset + `scripts/demo/seed.mjs`) runs inside `demo:record` for each flow; run it alone to
explore the seeded data with the `h8-trainer-local` server (port 5175). Output goes to `demo/` (gitignored).
Captions use macOS font paths hardcoded in `scripts/demo/record.mjs`.

## New flow

Create `scripts/demo/flows/NN-<name>.mjs` (next free number). Copy the shape of
`scripts/demo/flows/02-progress.mjs`:

```js
// <who> <does what>. (Ukrainian comment, like the others)
export default {
  id: 'NN-<name>',
  title: '<Ukrainian title>',
  subtitle: '<one line>',
  audience: 'client', // client | trainer | all | internal (sections in guide.mjs)
  async run(r) {
    const page = await r.open('<user>@demo.h8', '/')
    await r.step('<caption shown on the video>', async () => {
      await r.tap(page.getByRole('link', { name: 'Історія', exact: true }))
    }, { hold: 2000 })
  },
}
```

- Helpers on `r` (`scripts/demo/record.mjs`): `open(email, path)`, `step(caption, fn, { hold })`, `tap(locator)`,
  `type(locator, text)`, `wait(ms)`,
  `scroll(px)`. Prefer role/name locators with Ukrainian UI text.
- Need extra people or history? Add them to `scripts/demo/seed.mjs` (`*@demo.h8`).
- Record just that flow (`npm run demo:record -- NN`), watch `demo/videos/NN-<name>.mp4`, then rebuild the guide.
- Commit as `chore(demo): <flow>`.
