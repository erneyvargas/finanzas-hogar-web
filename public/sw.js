// Lets the installed app open without network. This site's own files and
// the pictures (account and category photos, receipts, the Google face)
// are cached; the money data from Supabase always goes to the network, so
// it is never served stale.
const CACHE = 'finanzas-v1'
// Kept apart so signing out can empty it (src/core/fotosEnCache.ts).
const FOTOS = 'finanzas-fotos-v1'
const MAXIMO_DE_FOTOS = 200

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icono.svg'])))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE && k !== FOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

/**
 * A Supabase Storage picture: its signed link changes on every load, so it
 * is kept under its path alone (no token). Google's photo keeps its URL.
 */
function claveDeFoto(url, req) {
  if (/\/storage\/v1\/object\/(sign|public|authenticated)\//.test(url.pathname)) return url.origin + url.pathname
  if (req.destination === 'image' && /(^|\.)googleusercontent\.com$/.test(url.hostname)) return url.href
  return null
}

async function guardarFoto(clave, respuesta) {
  const c = await caches.open(FOTOS)
  await c.put(clave, respuesta)
  const claves = await c.keys()
  // The oldest go first once there are too many.
  for (const k of claves.slice(0, Math.max(0, claves.length - MAXIMO_DE_FOTOS))) await c.delete(k)
}

/**
 * The picture asked with CORS (Supabase Storage and Google send it): a
 * readable answer, so the cache counts its real size. An opaque one would
 * weigh megabytes of quota each; where CORS fails, the page's own request
 * goes as it came and nothing is kept.
 */
function pedirFoto(req) {
  return fetch(req.url, { mode: 'cors', credentials: 'omit' }).catch(() => fetch(req))
}

/** From the cache at once, and refreshed behind it, so a changed photo shows on the next visit. */
function fotoDesdeCache(e, clave) {
  const red = pedirFoto(e.request)
  // The refresh belongs to the event from the start: once the cached copy
  // answers, a later waitUntil would be too late and the update lost.
  e.waitUntil(
    red
      .then((r) => (r.ok && r.type !== 'opaque' ? guardarFoto(clave, r.clone()) : undefined))
      .catch(() => {}),
  )
  e.respondWith(
    caches
      .open(FOTOS)
      .then((c) => c.match(clave))
      .then((hit) => hit ?? red),
  )
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  const clave = claveDeFoto(url, req)
  if (clave) return fotoDesdeCache(e, clave)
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
