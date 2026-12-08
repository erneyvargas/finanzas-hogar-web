import { ErrorDelServidor } from './reglas'
import type { FuenteDeMovimientos } from './fuente'

/**
 * Movements registered without a connection: kept on this device, per
 * account, and sent once the network is back. Each keeps the id the panel
 * gave it, so a send whose answer was lost is not stored twice.
 */
export interface Pendiente {
  /** The movement's own id (`p_id`). */
  id: string
  params: Record<string, unknown>
  /** «Gasto de $15.000 en Mercado», to show while it waits. */
  resumen: string
  /** What the server said when it refused it; it waits for the person then. */
  error?: string
  codigo?: string | null
}

const clave = (correo: string | null) => `movimientos-pendientes:${correo ?? ''}`

export function leerPendientes(correo: string | null): Pendiente[] {
  try {
    const l = JSON.parse(localStorage.getItem(clave(correo)) ?? '[]')
    return Array.isArray(l) ? l : []
  } catch {
    return []
  }
}

function escribir(correo: string | null, l: Pendiente[]) {
  if (l.length) localStorage.setItem(clave(correo), JSON.stringify(l))
  else localStorage.removeItem(clave(correo))
  // Other parts of this page (and other tabs) learn it at once.
  window.dispatchEvent(new Event('pendientes'))
}

/** False when the device has no room left to keep it. */
export function agregarPendiente(correo: string | null, p: Pendiente): boolean {
  try {
    escribir(correo, [...leerPendientes(correo).filter((x) => x.id !== p.id), p])
    return true
  } catch {
    return false
  }
}

/** On signing out: what was not sent does not stay on a shared computer. */
export function olvidarPendientes(correo: string | null) {
  try {
    localStorage.removeItem(clave(correo))
  } catch {
    // Nothing kept.
  }
}

export function quitarPendiente(correo: string | null, id: string) {
  escribir(correo, leerPendientes(correo).filter((x) => x.id !== id))
}

/** «Guardar igual» on a possible duplicate: it goes again, saying so. */
export function guardarIgual(correo: string | null, id: string) {
  escribir(
    correo,
    leerPendientes(correo).map((x) =>
      x.id === id ? { id: x.id, resumen: x.resumen, params: { ...x.params, p_guardar_igual: true } } : x,
    ),
  )
}

/** A failure that says nothing about the movement: no network, or no answer. */
export const esSinRed = (e: unknown) =>
  e instanceof ErrorDelServidor && (e.codigo === 'sin_red' || (e.codigo === null && typeof navigator !== 'undefined' && !navigator.onLine))

let enviando: Promise<number> | null = null

/**
 * Sends what waits, oldest first; gives how many were stored. Without
 * network it stops and keeps the rest; one the server refuses stays,
 * with the reason, for the person to decide.
 */
export function enviarPendientes(
  correo: string | null,
  ejecutar: FuenteDeMovimientos['ejecutar'],
): Promise<number> {
  // One send at a time: the online event and a tap on «Enviar» can meet.
  enviando ??= (async () => {
    let enviados = 0
    for (const p of leerPendientes(correo)) {
      if (p.error) continue
      try {
        await ejecutar('registrar_movimiento', p.params)
        quitarPendiente(correo, p.id)
        enviados += 1
      } catch (e) {
        const fallo = e instanceof ErrorDelServidor ? e : null
        if (fallo?.codigo === 'ya_existe') {
          // An earlier send landed and its answer was lost.
          quitarPendiente(correo, p.id)
          enviados += 1
        } else if (fallo?.codigo && fallo.codigo !== 'sin_red') {
          escribir(
            correo,
            leerPendientes(correo).map((x) => (x.id === p.id ? { ...x, error: fallo.message, codigo: fallo.codigo } : x)),
          )
        } else {
          break
        }
      }
    }
    return enviados
  })().finally(() => {
    enviando = null
  })
  return enviando
}
