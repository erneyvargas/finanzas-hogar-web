// Lets the installed app open without network. Only this site's own files
// are cached; Supabase and the fonts always go to the network, so money
// data is never served stale.
const CACHE = 'finanzas-v1'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icono.svg'])))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return

  // The page: the network first, so a new version shows at once; the cache when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copia = r.clone()
          caches.open(CACHE).then((c) => c.put('./', copia))
          return r
        })
        .catch(() => caches.match('./')),
    )
    return
  }
  // Built files carry a hash in their name: once cached they never change.
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((r) => {
            if (r.ok) {
              const copia = r.clone()
              caches.open(CACHE).then((c) => c.put(req, copia))
            }
            return r
          }),
      ),
    )
  }
})
