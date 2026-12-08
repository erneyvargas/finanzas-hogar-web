export type Pestana = 'resumen' | 'movimientos' | 'cuentas' | 'porvencer' | 'deudas'

/** `glifo`: the Material Symbol the phone's bottom bar shows over the name (CSS hides it on wide screens). */
export const PESTANAS: { id: Pestana; nombre: string; glifo: string }[] = [
  { id: 'resumen', nombre: 'Resumen', glifo: 'insights' },
  { id: 'movimientos', nombre: 'Movimientos', glifo: 'receipt_long' },
  { id: 'cuentas', nombre: 'Cuentas', glifo: 'account_balance_wallet' },
  { id: 'porvencer', nombre: 'Por vencer', glifo: 'calendar_month' },
  { id: 'deudas', nombre: 'Deudas', glifo: 'credit_score' },
]
const CLAVE_DE_PESTANA = 'pestana-del-tablero'

/** The tab left open last time, in this browser; Resumen the first time. */
export function pestanaGuardada(): Pestana {
  try {
    const guardada = localStorage.getItem(CLAVE_DE_PESTANA)
    return PESTANAS.some((p) => p.id === guardada) ? (guardada as Pestana) : 'resumen'
  } catch {
    return 'resumen'
  }
}

export function guardarPestana(p: Pestana) {
  try {
    localStorage.setItem(CLAVE_DE_PESTANA, p)
  } catch {
    // Blocked storage (private window): the tab just is not remembered.
  }
}
