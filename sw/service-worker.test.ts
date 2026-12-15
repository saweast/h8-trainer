// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync(path.resolve(import.meta.dirname, 'service-worker.js'), 'utf8')
const ORIGIN = 'https://h8-trainer.com'
const PHOTO = '/exercise-photos/bench-press/thumb.webp'

const file = (type: string, body = type) => new Response(body, { headers: { 'content-type': type } })
/** What Cloudflare sends for a file it does not have. */
const page = () => file('text/html', '<!doctype html>')

type Handler = (event: object) => void

/** Runs the worker's source against an in-memory Cache Storage and a made-up server. */
function worker(server: Record<string, () => Response>, precache: string[] = []) {
  const stores = new Map<string, Map<string, Response>>()
  const key = (request: { url: string } | string) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, store)
    return {
      match: async (request: string) => store.get(key(request))?.clone(),
      put: async (request: string, response: Response) => void store.set(key(request), response),
    }
  }
  const caches = {
    open: async (name: string) => open(name),
    match: async (request: string) => [...stores.values()].map((s) => s.get(key(request))).find(Boolean)?.clone(),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  }
  const fetch = vi.fn(async (request: { url: string }) => (server[key(request)] ?? page)())
  class Request {
    url: string
    constructor(url: string) {
      this.url = ORIGIN + url
    }
  }
  const handlers: Record<string, Handler> = {}
  const self = {
    __H8_VERSION__: 'new',
    __H8_PRECACHE__: precache,
    location: { origin: ORIGIN },
    addEventListener: (name: string, handler: Handler) => (handlers[name] = handler),
    skipWaiting: vi.fn(async () => {}),
  }
  new Function('self', 'caches', 'fetch', 'Request', source)(self, caches, fetch, Request)

  return {
    self,
    fetch,
    stores,
    install: () => new Promise((resolve, reject) => handlers.install({ waitUntil: (p: Promise<void>) => p.then(resolve, reject) })),
    get: (pathname: string) =>
      new Promise<Response>((resolve, reject) =>
        handlers.fetch({
          request: { method: 'GET', mode: 'no-cors', url: ORIGIN + pathname },
          respondWith: (p: Promise<Response>) => p.then(resolve, reject),
        }),
      ),
  }
}

describe('installing the offline app', () => {
  const server = {
    '/index.html': page,
    '/assets/app-1.js': () => file('text/javascript'),
    '/manifest.webmanifest': () => file('application/manifest+json'),
  }

  it('saves every file of the build', async () => {
    const sw = worker(server, Object.keys(server))
    await sw.install()
    expect([...sw.stores.get('h8-shell-new')!.keys()]).toEqual(Object.keys(server))
    expect(await sw.stores.get('h8-shell-new')!.get('/assets/app-1.js')!.text()).toBe('text/javascript')
    expect(sw.self.skipWaiting).toHaveBeenCalled()
  })

  it('fails without touching the saved app when the server sends the page instead of a script', async () => {
    const sw = worker(server, [...Object.keys(server), '/assets/not-published-yet.js'])
    await expect(sw.install()).rejects.toThrow('/assets/not-published-yet.js')
    expect(sw.stores.size).toBe(0)
    expect(sw.self.skipWaiting).not.toHaveBeenCalled()
  })

  it('fails on an error status too', async () => {
    const sw = worker({ ...server, '/assets/app-1.js': () => new Response('', { status: 503 }) }, Object.keys(server))
    await expect(sw.install()).rejects.toThrow('/assets/app-1.js')
  })
})

describe('exercise photos', () => {
  it('come from the network once, then from the cache', async () => {
    const sw = worker({ [PHOTO]: () => file('image/webp') })
    await sw.get(PHOTO)
    expect((await sw.get(PHOTO)).headers.get('content-type')).toBe('image/webp')
    expect(sw.fetch).toHaveBeenCalledTimes(1)
  })

  it('never keep a page in place of a missing photo', async () => {
    const server: Record<string, () => Response> = {}
    const sw = worker(server)
    await sw.get(PHOTO)
    expect(sw.stores.get('h8-photos')?.size).toBe(0)
    // A copy saved by an older version of the worker is replaced once the photo exists.
    sw.stores.get('h8-photos')!.set(PHOTO, page())
    server[PHOTO] = () => file('image/webp')
    expect((await sw.get(PHOTO)).headers.get('content-type')).toBe('image/webp')
    expect(sw.stores.get('h8-photos')!.get(PHOTO)!.headers.get('content-type')).toBe('image/webp')
  })
})
