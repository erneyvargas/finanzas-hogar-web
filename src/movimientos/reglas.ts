import { horaDe, diaDe } from '../tablero/calculo'

/**
 * What the web needs to register and correct movements. The rules that
 * guard the money (balance, duplicates, closed statements) live in the
 * server functions of migration 0041; this only decides what to offer
 * and which function to call.
 */

export type Tipo = 'expense' | 'income'

export interface Cuenta {
  id: string
  nombre: string
  /** `accounts.type`, such as `cash` or `credit_card`. */
  tipo: string
  /** Not archived and not deleted. */
  viva: boolean
  /** Signed link to the account's photo; absent when it has none. */
  foto?: string | null
}

export interface CategoriaDeMovimiento {
  id: string
  nombre: string
  tipo: string
  nivel: string
  padreId: string | null
  color: string | null
  viva: boolean
  /** Signed link to its photo; only rubros usually have one. */
  foto?: string | null
  /** `categories.icon`, a stored glyph name (see core/ui/glifos). */
  icono?: string | null
  /** `categories.sort_order`; the picker lists each level by it. */
  orden?: number | null
}

/** A movement of the month list; transfers never get here. */
export interface FilaDeMovimiento {
  id: string
  tipo: Tipo
  monto: number
  fecha: string
  cuentaId: string
  /** The category picked when registering (`category_id`). */
  categoriaId: string | null
  rubroId: string | null
  comercio: string | null
  nota: string | null
  /** `receipt_id`: the receipt attached as evidence, when there is one. */
  reciboId?: string | null
  /** Registered without network and still on this device: not on the server yet. */
  pendiente?: boolean
  /** The row its `reversal_of` points to, when it has one. See [esDevolucion]. */
  reversa?: CompraDevuelta | null
}

/**
 * The row an income's `reversal_of` points to, as the embed
 * [SELECT_DE_LA_COMPRA] brings it: the purchase when the income is a refund.
 */
export interface CompraDevuelta {
  /** Its `kind`. */
  tipo: string
  anulada: boolean
  borrada: boolean
  comercio: string | null
  nota: string | null
}

/**
 * What every query adds to read refunds. `reversal_of` is a self foreign
 * key: naming the column as the embed gives the many-to-one (the purchase);
 * `transactions!reversal_of` would give the refunds of each row instead.
 */
export const SELECT_DE_LA_COMPRA = 'reversa:reversal_of(kind, voided, deleted_at, merchant_name, note)'

/** The embedded row of [SELECT_DE_LA_COMPRA] as [CompraDevuelta]; `null` when there is none. */
export function compraDe(cruda: unknown): CompraDevuelta | null {
  const c = (Array.isArray(cruda) ? cruda[0] : cruda) as
    | { kind?: string; voided?: boolean | null; deleted_at?: string | null; merchant_name?: string | null; note?: string | null }
    | null
    | undefined
  if (!c) return null
  return {
    tipo: c.kind ?? '',
    anulada: c.voided === true,
    borrada: c.deleted_at != null,
    comercio: c.merchant_name ?? null,
    nota: c.note ?? null,
  }
}

/**
 * A refund (devolución): a live income whose `reversal_of` points to a live
 * expense, the purchase. An income pointing to a voided or deleted row is a
 * correction of the three-groups migration and stays ordinary income. Same
 * rule as the phone's `sqlEsDevolucion`; it is the only way the web asks it.
 */
export function esDevolucion(m: { tipo: string; anulado?: boolean; reversa?: CompraDevuelta | null }): boolean {
  const c = m.reversa
  return m.tipo === 'income' && m.anulado !== true && !!c && c.tipo === 'expense' && !c.anulada && !c.borrada
}

/** What a movement adds to spending: an expense its amount, a refund its amount negative, anything else 0. */
export function gastoNeto(m: FilaDeMovimiento): number {
  if (m.tipo === 'expense') return m.monto
  return esDevolucion(m) ? -m.monto : 0
}

/** Whether a movement counts as income: never a refund. */
export function cuentaComoIngreso(m: FilaDeMovimiento): boolean {
  return m.tipo === 'income' && !esDevolucion(m)
}

/**
 * «Devolución · TV» for a refund, `null` for anything else. The purchase's
 * title: its merchant, else its note, else the category (the refund keeps
 * the purchase's).
 */
export function tituloDeDevolucion(m: FilaDeMovimiento, categorias: CategoriaDeMovimiento[]): string | null {
  if (!esDevolucion(m)) return null
  const hoja = rutaDeCategoria(m.categoriaId, categorias).texto.split(' › ').filter((p) => p !== 'General').pop()
  const compra = m.reversa?.comercio?.trim() || m.reversa?.nota?.trim() || hoja || 'compra'
  return `Devolución · ${compra}`
}

/** Where a stored receipt can be seen: a short-lived signed link, and whether it is a PDF. */
export interface EnlaceDeFactura {
  url: string
  pdf: boolean
}

export interface DatosDeMovimientos {
  hogarId: string
  movimientos: FilaDeMovimiento[]
  cuentas: Cuenta[]
  categorias: CategoriaDeMovimiento[]
  /**
   * The household's last movements (any month), for merchant and note
   * suggestions; without it, the month's movements are used.
   */
  historial?: TextoDelHistorial[]
}

export interface TextoDelHistorial {
  tipo: Tipo
  comercio: string | null
  nota: string | null
  categoriaId: string | null
  fecha: string
  /** For the shortcuts and the usual amount; absent in older data. */
  monto?: number
  cuentaId?: string
}

export type FuncionDelServidor =
  | 'registrar_movimiento'
  | 'cambiar_categoria'
  | 'cambiar_cuenta'
  | 'cambiar_fecha'
  | 'cambiar_monto'
  | 'cambiar_nota'
  /** Migration 0054 of the phone app's repository. */
  | 'cambiar_comercio'
  | 'borrar_movimiento'

export interface Llamada {
  funcion: FuncionDelServidor
  params: Record<string, unknown>
}

/** Same account types the server accepts for each kind. */
const ACEPTAN: Record<Tipo, string[]> = {
  expense: ['cash', 'debit', 'wallet', 'voucher', 'credit_card'],
  income: ['cash', 'debit', 'wallet', 'voucher', 'savings', 'investment', 'receivable'],
}

export function cuentasPara(tipo: Tipo, cuentas: Cuenta[]): Cuenta[] {
  return cuentas.filter((c) => c.viva && ACEPTAN[tipo].includes(c.tipo))
}

/**
 * The accounts of [ofrecidas] ranked by how many movements of [tipo] use
 * them, ties by name; unused ones are left out. Counting the month on
 * screen is good enough to put the usual accounts first.
 */
export function masUsadas(movimientos: FilaDeMovimiento[], tipo: Tipo, ofrecidas: Cuenta[]): string[] {
  const usos = new Map<string, number>()
  for (const m of movimientos) {
    if (m.tipo === tipo) usos.set(m.cuentaId, (usos.get(m.cuentaId) ?? 0) + 1)
  }
  return ofrecidas
    .filter((c) => usos.has(c.id))
    .sort((a, b) => usos.get(b.id)! - usos.get(a.id)! || a.nombre.localeCompare(b.nombre, 'es'))
    .map((c) => c.id)
}

/** The categories a movement of [tipo] can take: live subcategories. */
export function categoriasPara(tipo: Tipo, categorias: CategoriaDeMovimiento[]): CategoriaDeMovimiento[] {
  return categorias.filter((c) => c.viva && c.tipo === tipo && c.nivel === 'subcategory')
}

/** `Rubro › Categoría › Subcategoría`, and the rubro color. */
export function rutaDeCategoria(
  id: string | null,
  categorias: CategoriaDeMovimiento[],
): { texto: string; color: string | null } {
  const porId = new Map(categorias.map((c) => [c.id, c]))
  const nombres: string[] = []
  let color: string | null = null
  for (let c = id ? porId.get(id) : undefined; c && nombres.length < 5; c = c.padreId ? porId.get(c.padreId) : undefined) {
    nombres.unshift(c.nombre)
    color = c.color ?? color
  }
  return { texto: nombres.join(' › ') || 'Sin categoría', color }
}

/**
 * The instant to send for the Bogotá day [dia]: that day at the time of
 * day of [referencia] (now for a new movement, the original time when a
 * correction moves the day), written with Bogotá's offset.
 */
export function fechaParaServidor(dia: string, referencia: string | Date): string {
  return `${dia}T${horaDe(referencia)}-05:00`
}

export interface Edicion {
  monto: number
  categoriaId: string
  cuentaId: string
  dia: string
  nota: string
  /** Absent: the merchant is not part of this correction. */
  comercio?: string
}

/** The functions a correction has to call, one per changed field. */
export function cambiosDe(original: FilaDeMovimiento, editado: Edicion): Llamada[] {
  const p_id = original.id
  const llamadas: Llamada[] = []
  if (editado.categoriaId !== original.categoriaId) {
    llamadas.push({ funcion: 'cambiar_categoria', params: { p_id, p_category_id: editado.categoriaId } })
  }
  if (editado.cuentaId !== original.cuentaId) {
    llamadas.push({ funcion: 'cambiar_cuenta', params: { p_id, p_account_id: editado.cuentaId } })
  }
  if (editado.monto !== original.monto) {
    llamadas.push({ funcion: 'cambiar_monto', params: { p_id, p_amount: editado.monto } })
  }
  if (editado.dia !== diaDe(original.fecha)) {
    llamadas.push({
      funcion: 'cambiar_fecha',
      params: { p_id, p_occurred_at: fechaParaServidor(editado.dia, original.fecha) },
    })
  }
  const nota = editado.nota.trim()
  if (nota !== (original.nota ?? '').trim()) {
    llamadas.push({ funcion: 'cambiar_nota', params: { p_id, p_note: nota || null } })
  }
  // As the server keeps it: trimmed, inner spaces collapsed, blank is none.
  const limpio = (t: string | null | undefined) => (t ?? '').trim().replace(/\s+/g, ' ')
  if (editado.comercio !== undefined && limpio(editado.comercio) !== limpio(original.comercio)) {
    llamadas.push({ funcion: 'cambiar_comercio', params: { p_id, p_merchant_name: limpio(editado.comercio) || null } })
  }
  return llamadas
}

export interface Gemelo {
  movimientoId: string
  fecha: string
  comercio: string | null
}

/** A rejection of a server function, ready to show. */
export class ErrorDelServidor extends Error {
  readonly codigo: string | null
  readonly duplicado: Gemelo | null

  constructor(mensaje: string, codigo: string | null, duplicado: Gemelo | null = null) {
    super(mensaje)
    this.name = 'ErrorDelServidor'
    this.codigo = codigo
    this.duplicado = duplicado
  }
}

export const MENSAJE_GENERICO = 'No se pudo guardar. Intenta de nuevo en un momento.'

/**
 * The server rules raise SQLSTATE P0001 with the Spanish text in
 * `message` and a stable code in `details`. Anything else (network,
 * constraint, permission) gets a plain message: nothing technical.
 */
export function traducirError(e: {
  code?: string | null
  message?: string | null
  details?: string | null
  hint?: string | null
}): ErrorDelServidor {
  // A duplicate key on a register means a save with this same id already
  // landed (the answer was lost on the way back): the panel takes it as saved.
  if (e.code === '23505') return new ErrorDelServidor(MENSAJE_GENERICO, 'ya_existe')
  if (e.code === 'PGRST202') {
    return new ErrorDelServidor(
      'El servidor todavía no tiene esta corrección: falta aplicar la última migración de la base de datos.',
      'sin_funcion',
    )
  }
  // No network (supabase-js reports the failed fetch in `message`): nothing is known of the save.
  if (!e.code && /failed to fetch|networkerror|load failed|network request failed/i.test(e.message ?? '')) {
    return new ErrorDelServidor('No hay conexión con el servidor. Revisa tu internet.', 'sin_red')
  }
  if (e.code !== 'P0001' || !e.message) return new ErrorDelServidor(MENSAJE_GENERICO, null)
  const codigo = e.details || null
  let gemelo: Gemelo | null = null
  if (codigo === 'posible_duplicado' && e.hint) {
    try {
      const h = JSON.parse(e.hint) as { movimiento_id?: string; fecha?: string; comercio?: string | null }
      gemelo = { movimientoId: h.movimiento_id ?? '', fecha: h.fecha ?? '', comercio: h.comercio ?? null }
    } catch {
      gemelo = { movimientoId: '', fecha: '', comercio: null }
    }
  }
  if (codigo === 'posible_duplicado' && !gemelo) gemelo = { movimientoId: '', fecha: '', comercio: null }
  return new ErrorDelServidor(e.message, codigo, gemelo)
}

/** `12.000`, `$ 12000` or `12000,5` to a number; `NaN` when it is not one. */
export function leerMonto(texto: string): number {
  const limpio = texto.replace(/[$\s.]/g, '').replace(',', '.')
  return limpio ? Number(limpio) : NaN
}
