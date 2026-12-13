// Keeps the app shell available offline. Menu data itself is cached by the page in localStorage.
const CACHE = 'nashty-shell-v1'
const SHELL = ['/', '/manifest.webmanifest', '/icons/logo-96.webp', '/icons/icon-192.png']

// Also saves the built JS and CSS that the page links to, so the first visit already works offline later.
async function install() {
  const c = await caches.open(CACHE)
  await c.addAll(SHELL)
  const page = await c.match('/')
  const html = page ? await page.text() : ''
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
  await c.addAll(assets)
}

self.addEventListener('install', (event) => {
  event.waitUntil(install().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function put(request, response) {
  if (response && response.ok) {
    const copy = response.clone()
    caches.open(CACHE).then((c) => c.put(request, copy))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // Pages: try the network first so updates show at once, fall back to the saved page.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => put('/', res))
        .catch(() => caches.match('/', { ignoreVary: true })),
    )
    return
  }

  const sameOrigin = url.origin === self.location.origin
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com'
  if (!sameOrigin && !fonts) return

  // Built files have a hash in their name and never change, so the saved copy is safe to use.
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => {
      const net = fetch(req)
        .then((res) => put(req, res))
        .catch(() => hit)
      return hit || net
    }),
  )
})
