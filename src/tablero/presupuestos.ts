import { v4 as uuidv4, v5 as uuidv5 } from 'uuid'

/**
 * What each rubro may spend in a month: rubro id → amount. They live in
 * the `budgets` table the phone app writes, so both show the same.
 */
export type Presupuestos = Record<string, number>

/** A row of `budgets`, as much as the web reads of it. */
export interface FilaDePresupuesto {
  id: string
  rubroId: string
  /** First day of its month, `YYYY-MM-01`. */
  periodo: string
  monto: number
  borrado: boolean
}

/** `2026-12` → `2026-12-01`, the day `budgets.period_month` keeps. */
export const periodoDe = (mes: string) => `${mes}-01`

/**
 * The budgets that hold in [mes], the way the phone reads them: a budget
 * carries forward from the latest month that set it, until a later month
 * sets another or removes it (a deleted row of that month, its
 * «tombstone», wins over the older live one). It never reaches back.
 */
export function presupuestosDelMes(filas: FilaDePresupuesto[], mes: string): Presupuestos {
  const hasta = periodoDe(mes)
  const ultimo = new Map<string, FilaDePresupuesto>()
  for (const f of filas) {
    if (f.periodo > hasta) continue
    const antes = ultimo.get(f.rubroId)
    // Within one month a live row beats a deleted one: the phone revives the same row.
    if (!antes || f.periodo > antes.periodo || (f.periodo === antes.periodo && antes.borrado && !f.borrado))
      ultimo.set(f.rubroId, f)
  }
  const fuera: Presupuestos = {}
  for (const [rubro, f] of ultimo) if (!f.borrado && f.monto > 0) fuera[rubro] = f.monto
  return fuera
}

/** One write to `budgets`. */
export type Escritura =
  | { tipo: 'insertar'; fila: { id: string; rubroId: string; periodo: string; monto: number; borrado: boolean } }
  | { tipo: 'actualizar'; id: string; monto?: number; borrado: boolean }

/**
 * The id the phone gives a tombstone written over an inherited budget
 * (`idDeContenido` in its PresupuestoRepository): both sides compute the
 * same, so they land on one row. Dart prints the period as a local DateTime (no «Z»).
 */
export function idDeLapida(hogarId: string, rubroId: string, mes: string): string {
  return uuidv5(`${hogarId}|${rubroId}|${periodoDe(mes)} 00:00:00.000`, uuidv5.URL)
}

/**
 * The writes that set [cambios] (rubro → amount, or null to remove) for
 * [mes], the phone's rules:
 * - Setting reuses the month's row, even a deleted one (it revives it):
 *   a second live row for the same month breaks a unique index.
 * - Removing deletes the month's row; a budget inherited from an earlier
 *   month gets a deleted row of this month instead, so the earlier month
 *   keeps its own. That row keeps the inherited amount: the table checks
 *   amount > 0 even on deleted rows.
 */
export function escriturasDePresupuestos(
  hogarId: string,
  mes: string,
  cambios: Record<string, number | null>,
  filas: FilaDePresupuesto[],
  nuevoId: () => string = uuidv4,
): Escritura[] {
  const periodo = periodoDe(mes)
  const vigentes = presupuestosDelMes(filas, mes)
  const escrituras: Escritura[] = []
  for (const [rubroId, monto] of Object.entries(cambios)) {
    const delMes = filas.filter((f) => f.rubroId === rubroId && f.periodo === periodo)
    const viva = delMes.find((f) => !f.borrado)
    if (monto !== null && monto > 0) {
      if (viva) {
        if (viva.monto !== monto) escrituras.push({ tipo: 'actualizar', id: viva.id, monto, borrado: false })
      } else if (delMes[0]) {
        escrituras.push({ tipo: 'actualizar', id: delMes[0].id, monto, borrado: false })
      } else {
        escrituras.push({ tipo: 'insertar', fila: { id: nuevoId(), rubroId, periodo, monto, borrado: false } })
      }
    } else if (viva) {
      escrituras.push({ tipo: 'actualizar', id: viva.id, borrado: true })
    } else if (vigentes[rubroId] && delMes.length === 0) {
      escrituras.push({
        tipo: 'insertar',
        fila: { id: idDeLapida(hogarId, rubroId, mes), rubroId, periodo, monto: vigentes[rubroId], borrado: true },
      })
    }
  }
  return escrituras
}

/** How a rubro goes against its budget: the share used (0–1, capped) and what is left (negative: over). */
export function contraElPresupuesto(gasto: number, tope: number) {
  return { usado: tope > 0 ? Math.min(1, gasto / tope) : 1, queda: tope - gasto }
}

/**
 * Where budgets were kept before they reached the database: this browser.
 * Read once to carry them over, then forgotten.
 */
const CLAVE_ANTERIOR = 'presupuestos-por-rubro'

export function presupuestosDeEsteNavegador(): Presupuestos {
  try {
    const texto = localStorage.getItem(CLAVE_ANTERIOR)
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

export function olvidarPresupuestosDeEsteNavegador() {
  try {
    localStorage.removeItem(CLAVE_ANTERIOR)
  } catch {
    // Nothing to forget.
  }
}
