/**
 * What each person sets for themself on this device: the theme and the
 * profile photo. Kept in localStorage, so nothing here touches the
 * household's data or the session token.
 */

export type Tema = 'auto' | 'claro' | 'oscuro'

const CLAVE_TEMA = 'tema'

/** The theme chosen here; `auto` follows the phone or computer. */
export function temaGuardado(): Tema {
  try {
    const t = localStorage.getItem(CLAVE_TEMA)
    return t === 'claro' || t === 'oscuro' ? t : 'auto'
  } catch {
    return 'auto'
  }
}

/**
 * Puts [tema] on `<html data-tema>` (index.css reads it) and remembers it.
 * index.html applies the stored one before the first paint, so the page
 * never flashes the other theme.
 */
export function aplicarTema(tema: Tema) {
  const raiz = document.documentElement
  if (tema === 'auto') delete raiz.dataset.tema
  else raiz.dataset.tema = tema
  try {
    if (tema === 'auto') localStorage.removeItem(CLAVE_TEMA)
    else localStorage.setItem(CLAVE_TEMA, tema)
  } catch {
    // Private mode: the theme holds until the page closes.
  }
}

const claveDeFoto = (correo: string | null) => `foto-de-perfil:${correo ?? ''}`

/** The photo this person put on this device, as a `data:` URL. */
export function fotoGuardada(correo: string | null): string | null {
  try {
    return localStorage.getItem(claveDeFoto(correo))
  } catch {
    return null
  }
}

/** Stores [foto] (or forgets it with `null`); false when the device has no room for it. */
export function guardarFoto(correo: string | null, foto: string | null): boolean {
  try {
    if (foto) localStorage.setItem(claveDeFoto(correo), foto)
    else localStorage.removeItem(claveDeFoto(correo))
    return true
  } catch {
    return false
  }
}

/** The middle square of a photo, [lado] px, as a JPEG `data:` URL of a few KB. */
export async function fotoReducida(archivo: Blob, lado = 192): Promise<string> {
  const imagen = await createImageBitmap(archivo)
  const corte = Math.min(imagen.width, imagen.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lado
  lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Sin canvas')
  ctx.drawImage(imagen, (imagen.width - corte) / 2, (imagen.height - corte) / 2, corte, corte, 0, 0, lado, lado)
  imagen.close()
  return lienzo.toDataURL('image/jpeg', 0.85)
}

/** «Erney Vargas» → «EV»; with no name, the email's first letter. */
export function iniciales(nombre: string | null, correo: string | null): string {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length) return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase()
  return (correo?.[0] ?? '?').toUpperCase()
}
