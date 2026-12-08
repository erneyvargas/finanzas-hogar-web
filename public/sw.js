// Lets the installed app open without network. This site's own files and
// the pictures (account and category photos, receipts, the Google face)
// are cached; the money data from Supabase always goes to the network, so
// it is never served stale.
const CACHE = 'finanzas-v2'
// The built files, one cache per published version, named after the hash
// of its entry script. Only the newest two are kept: the current one, and
// the one a tab still open from before may ask a late chunk of.
const ARCHIVOS = 'finanzas-archivos-'
const VERSIONES_GUARDADAS = 2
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
      .then((claves) =>
        Promise.all(
          claves.filter((k) => k !== CACHE && k !== FOTOS && !k.startsWith(ARCHIVOS)).map((k) => caches.delete(k)),
        ),
      )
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

/** The caches of built files, oldest first (caches.keys keeps the order they were made in). */
async function versiones() {
  return (await caches.keys()).filter((k) => k.startsWith(ARCHIVOS))
}

/**
 * A page from the network names its entry script: a new name is a new
 * version, which gets its own cache, and the versions past the newest two
 * are dropped with everything they held.
 */
async function notarVersion(pagina) {
  const id = /\/assets\/index-([\w-]+)\.js/.exec(await pagina.text())?.[1]
  if (!id) return
  const antes = await versiones()
  if (antes.at(-1) === ARCHIVOS + id) return
  if (antes.includes(ARCHIVOS + id)) await caches.delete(ARCHIVOS + id)
  await caches.open(ARCHIVOS + id)
  const todas = await versiones()
  await Promise.all(todas.slice(0, Math.max(0, todas.length - VERSIONES_GUARDADAS)).map((k) => caches.delete(k)))
}

// The page's version is noted while its first files already arrive: they wait for it.
let notando = Promise.resolve()

async function guardarArchivo(req, respuesta) {
  await notando
  const actual = await caches.open((await versiones()).at(-1) ?? ARCHIVOS + 'inicial')
  // A file the new version shares with an older one is copied over, so it
  // stays when the older version's cache goes.
  if (!(await actual.match(req))) await actual.put(req, respuesta)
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
          if (r.ok) {
            const copia = r.clone()
            const texto = r.clone()
            notando = notarVersion(texto).catch(() => {})
            e.waitUntil(Promise.all([caches.open(CACHE).then((c) => c.put('./', copia)), notando]).catch(() => {}))
          }
          return r
        })
        .catch(() => caches.match('./')),
    )
    return
  }
  // Built files carry a hash in their name: once cached they never change.
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => {
        if (hit) {
          e.waitUntil(guardarArchivo(req, hit.clone()).catch(() => {}))
          return hit
        }
        return fetch(req).then((r) => {
          if (r.ok) e.waitUntil(guardarArchivo(req, r.clone()).catch(() => {}))
          return r
        })
      }),
    )
  }
})
