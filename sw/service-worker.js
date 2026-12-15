/*
 * Offline app shell for the gym (weak or no signal). Built into dist/sw.js by the offlineShell
 * plugin in vite.config.ts, which fills in VERSION and PRECACHE (every file of this build).
 *
 * - Pages: the cached index.html at once, so the app opens without network (the router takes it
 *   from there; the server answers a deep link with the same file).
 * - Built files (/assets/*, hashed): from the cache. The previous build's cache is kept too, so
 *   a screen still open on the old version can load its lazy parts after an update.
 * - Exercise photos: cached as they are viewed.
 * - Everything else (Supabase, Google): straight to the network. Data offline comes from the
 *   app's own saved query cache, not from here.
 *
 * A new build takes over at once (skipWaiting); the open screen keeps its version until the next
 * launch, so a workout in progress is never reloaded under the user.
 */
const VERSION = self.__H8_VERSION__
const PRECACHE = self.__H8_PRECACHE__
const SHELL = `h8-shell-${VERSION}`
const PHOTOS = 'h8-photos'
const KEEP_SHELLS = 2

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Everything is downloaded and checked before the first write: a failed install leaves the saved app
      // as it was, and the browser tries again at a later launch.
      const files = await Promise.all(PRECACHE.map(download))
      const cache = await caches.open(SHELL)
      await Promise.all(files.map((file, i) => cache.put(PRECACHE[i], file)))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Shell caches in install order (oldest first); keep this one and the one before it.
      const order = JSON.parse((await (await caches.open('h8-meta')).match('order').then((r) => r?.text())) ?? '[]')
      const next = [...order.filter((name) => name !== SHELL), SHELL]
      const keep = new Set(next.slice(-KEEP_SHELLS))
      for (const name of await caches.keys()) {
        if (name.startsWith('h8-shell-') && !keep.has(name)) await caches.delete(name)
      }
      await (await caches.open('h8-meta')).put('order', new Response(JSON.stringify([...keep])))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // Real static pages (privacy, terms) are their own files; every other path is the app.
    const file = url.pathname.endsWith('.html') && url.pathname !== '/index.html' ? url.pathname : '/index.html'
    event.respondWith(fromCache(file).then((hit) => hit ?? fetch(request)))
    return
  }

  if (url.pathname.startsWith('/exercise-photos/')) {
    event.respondWith(cacheFirst(request, PHOTOS))
    return
  }

  event.respondWith(fromCache(url.pathname).then((hit) => hit ?? fetch(request)))
})

/** This build's copy first, then an older build's (for a screen still running it). */
async function fromCache(path) {
  return (await (await caches.open(SHELL)).match(path)) ?? (await caches.match(path))
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  // Also checked on the way out: a page saved as a photo by an earlier version is fetched again.
  if (hit && !isPage(hit)) return hit
  const response = await fetch(request)
  if (response.ok && !isPage(response)) void cache.put(request, response.clone())
  return response
}

async function download(url) {
  // `cache: 'reload'`: straight from the server, never from a stale HTTP cache.
  const response = await fetch(new Request(url, { cache: 'reload' }))
  if (!response.ok || (isPage(response) && !url.endsWith('.html'))) throw new Error(`offline shell: no ${url}`)
  return new Response(await response.blob(), { headers: response.headers })
}

/**
 * Cloudflare answers a missing file with index.html and status 200 (a deep link needs that), so a script
 * or a photo that is not there, for example while a release is being published, looks like a success.
 */
function isPage(response) {
  return (response.headers.get('content-type') ?? '').startsWith('text/html')
}
