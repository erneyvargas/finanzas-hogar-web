import type { Movimiento } from '../tablero/calculo'
import type { Pendiente } from './pendientes'
import type { CategoriaDeMovimiento, DatosDeMovimientos, FilaDeMovimiento } from './reglas'

/** The ancestor of [id] at [nivel] (the category itself when it is that level). */
function ancestro(id: string | null, nivel: string, categorias: CategoriaDeMovimiento[]): string | null {
  const porId = new Map(categorias.map((c) => [c.id, c]))
  let c = id ? porId.get(id) : undefined
  for (let n = 0; c && n < 5; n++) {
    if (c.nivel === nivel) return c.id
    c = c.padreId ? porId.get(c.padreId) : undefined
  }
  return null
}

const texto = (v: unknown) => (typeof v === 'string' && v ? v : null)

/**
 * A movement still waiting on this device, as a row of the list: the
 * registration it will send, marked as not sent. Null for anything but a
 * new expense or income (nothing else waits today).
 */
export function filaDePendiente(p: Pendiente, categorias: CategoriaDeMovimiento[]): FilaDeMovimiento | null {
  const { p_kind: tipo, p_amount: monto, p_occurred_at: fecha, p_account_id: cuentaId, p_category_id: categoriaId } = p.params
  if ((tipo !== 'expense' && tipo !== 'income') || typeof monto !== 'number' || typeof fecha !== 'string') return null
  if (typeof cuentaId !== 'string') return null
  const categoria = texto(categoriaId)
  return {
    id: texto(p.params.p_id) ?? p.id,
    tipo,
    monto,
    fecha,
    cuentaId,
    categoriaId: categoria,
    rubroId: ancestro(categoria, 'rubro', categorias),
    comercio: texto(p.params.p_merchant_name),
    nota: texto(p.params.p_note),
    pendiente: true,
  }
}

/** The waiting rows to show with [datos]: those not on the server yet. */
export function filasPendientes(pendientes: Pendiente[], datos: DatosDeMovimientos): FilaDeMovimiento[] {
  const enServidor = new Set(datos.movimientos.map((m) => m.id))
  return pendientes
    .map((p) => filaDePendiente(p, datos.categorias))
    .filter((f): f is FilaDeMovimiento => f !== null && !enServidor.has(f.id))
}

/** The same row as the summary counts it: by rubro and level-2 category. */
export function movimientoDePendiente(f: FilaDeMovimiento, datos: DatosDeMovimientos): Movimiento {
  return {
    id: f.id,
    tipo: f.tipo,
    monto: f.monto,
    fecha: f.fecha,
    rubroId: f.rubroId,
    categoriaId: ancestro(f.categoriaId, 'category', datos.categorias),
    anulado: false,
    tipoDeCuenta: datos.cuentas.find((c) => c.id === f.cuentaId)?.tipo ?? null,
  }
}
