import { olvidarPendientes } from '../movimientos/pendientes'

/**
 * What this browser keeps of a person's money, dropped when they sign
 * out, so the next person at a shared computer finds none of it: the
 * movements not sent yet, the debt plan's numbers, the budgets of before
 * they reached the database, and the tab's remembered month and filters.
 * Device settings (theme, the photo chosen here) stay.
 */
export function olvidarAlSalir(correo: string | null) {
  olvidarPendientes(correo)
  for (const clave of ['plan-de-deudas-estrategia', 'plan-de-deudas-extra', 'presupuestos-por-rubro']) {
    try {
      localStorage.removeItem(clave)
    } catch {
      // Blocked storage kept nothing.
    }
  }
  try {
    sessionStorage.clear()
  } catch {
    // Same.
  }
}
