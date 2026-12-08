/**
 * The pictures kept on this device: public/sw.js caches every photo
 * (accounts, categories, receipts, the Google face) under its path, and
 * here are the last signed links, so the photos show with no network.
 */

/** Same name as FOTOS in public/sw.js. */
const CACHE_DE_FOTOS = 'finanzas-fotos-v1'
const CLAVE_DE_ENLACES = 'fotos-firmadas'

/** The last signed link of each photo path. */
export function enlacesRecordados(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_DE_ENLACES) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

export function recordarEnlaces(nuevos: Map<string, string>) {
  if (nuevos.size === 0) return
  try {
    localStorage.setItem(CLAVE_DE_ENLACES, JSON.stringify({ ...enlacesRecordados(), ...Object.fromEntries(nuevos) }))
  } catch {
    // Full: the photos simply need the network next time.
  }
}

/** On sign-out: the household's pictures leave the device with the session. */
export async function olvidarFotosEnCache() {
  try {
    localStorage.removeItem(CLAVE_DE_ENLACES)
  } catch {
    // Nothing to forget.
  }
  try {
    if (typeof caches !== 'undefined') await caches.delete(CACHE_DE_FOTOS)
  } catch {
    // No cache API (an old browser, or not a secure page): nothing was kept.
  }
}
