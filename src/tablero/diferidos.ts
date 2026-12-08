import { diferido } from '../core/diferido'
import { Calendario } from '../movimientos/CampoDeFecha'

/*
 * What the first screen does not need comes in its own file: the other
 * tabs and the panels they open. Each shows in a <Suspense>.
 */
export const Cuentas = diferido(() => import('../cuentas/Cuentas').then((m) => m.Cuentas))
export const PanelDeCuenta = diferido(() => import('../cuentas/PanelDeCuenta').then((m) => m.PanelDeCuenta))
export const PorVencer = diferido(() => import('../porvencer/PorVencer').then((m) => m.PorVencer))
export const PanelDeRegla = diferido(() => import('../recurrentes/PanelDeRegla').then((m) => m.PanelDeRegla))
export const PlanDeDeudas = diferido(() => import('../deudas/PlanDeDeudas').then((m) => m.PlanDeDeudas))
export const DesdeFactura = diferido(() => import('../facturas/DesdeFactura').then((m) => m.DesdeFactura))
export const VisorDeFactura = diferido(() => import('../movimientos/VisorDeFactura').then((m) => m.VisorDeFactura))
export const Ajustes = diferido(() => import('../ajustes/Ajustes').then((m) => m.Ajustes))

/** All of them, fetched ahead once the first screen is up: then they open at once, and offline. */
export function precargarTodo() {
  return Promise.all(
    [Cuentas, PanelDeCuenta, PorVencer, PanelDeRegla, PlanDeDeudas, DesdeFactura, VisorDeFactura, Ajustes, Calendario].map((c) =>
      c.precargar(),
    ),
  )
}
