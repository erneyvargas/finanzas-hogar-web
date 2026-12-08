/**
 * What each rubro may spend in a month. The database has no place for it yet,
 * so it lives in this browser (localStorage): another browser or the phone
 * does not see it. Blocked storage just means no budgets.
 */
export type Presupuestos = Record<string, number>

const CLAVE = 'presupuestos-por-rubro'

export function leerPresupuestos(): Presupuestos {
  try {
    const texto = localStorage.getItem(CLAVE)
    const crudo = texto ? (JSON.parse(texto) as unknown) : null
    if (!crudo || typeof crudo !== 'object') return {}
    return Object.fromEntries(
      Object.entries(crudo as Record<string, unknown>).filter(
        (e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0,
      ),
    )
  } catch {
    return {}
  }
}

export function guardarPresupuestos(p: Presupuestos) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(p))
  } catch {
    // Not kept; the page keeps working.
  }
}

/** How a rubro goes against its budget: the share used (0–1, capped) and what is left (negative: over). */
export function contraElPresupuesto(gasto: number, tope: number) {
  return { usado: tope > 0 ? Math.min(1, gasto / tope) : 1, queda: tope - gasto }
}
