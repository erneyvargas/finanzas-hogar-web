import { dinero } from '../core/formato'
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
  /** The rows whose `reversal_of` points to this one; see [devueltoDe]. */
  devoluciones?: HijaDeCompra[]
}

/** A row whose `reversal_of` points to a purchase, as the reverse embed brings it. */
export interface HijaDeCompra {
  id: string
  /** Its `kind`. */
  tipo: string
  monto: number
  anulada: boolean
  borrada: boolean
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
  /** Only with [SELECT_PARA_CORREGIR]: its id and amount, the rows pointing to it, and whether a live card plan defers it. */
  id?: string
  monto?: number
  devoluciones?: HijaDeCompra[]
  diferida?: boolean
}

/**
 * What every query adds to read refunds. `reversal_of` is a self foreign
 * key: naming the column as the embed gives the many-to-one (the purchase);
 * `transactions!reversal_of` would give the refunds of each row instead.
 */
export const SELECT_DE_LA_COMPRA = 'reversa:reversal_of(kind, voided, deleted_at, merchant_name, note)'

const COLUMNAS_DE_HIJA = 'id, amount, kind, voided, deleted_at'

/**
 * [SELECT_DE_LA_COMPRA] plus what the correction guards need: the
 * purchase's amount, its other refunds and its card plan
 * (`card_installment_plans.origin_transaction_id`), and this row's own
 * refunds. `transactions!reversal_of` is the reverse embed (the rows whose
 * `reversal_of` points here).
 */
export const SELECT_PARA_CORREGIR =
  `reversa:reversal_of(id, kind, voided, deleted_at, merchant_name, note, amount, ` +
  `devoluciones:transactions!reversal_of(${COLUMNAS_DE_HIJA}), ` +
  `planes:card_installment_plans!origin_transaction_id(id, deleted_at)), ` +
  `devoluciones:transactions!reversal_of(${COLUMNAS_DE_HIJA})`

/** The rows of a reverse embed as [HijaDeCompra]; `undefined` when the query did not ask for them. */
export function hijasDe(crudas: unknown): HijaDeCompra[] | undefined {
  if (!Array.isArray(crudas)) return undefined
  return (crudas as { id: string; amount: unknown; kind: string; voided?: boolean | null; deleted_at?: string | null }[]).map((h) => ({
    id: h.id,
    tipo: h.kind,
    monto: Number(h.amount),
    anulada: h.voided === true,
    borrada: h.deleted_at != null,
  }))
}

/** The embedded row of [SELECT_DE_LA_COMPRA] as [CompraDevuelta]; `null` when there is none. */
export function compraDe(cruda: unknown): CompraDevuelta | null {
  const c = (Array.isArray(cruda) ? cruda[0] : cruda) as
    | {
        id?: string
        kind?: string
        voided?: boolean | null
        deleted_at?: string | null
        merchant_name?: string | null
        note?: string | null
        amount?: unknown
        devoluciones?: unknown
        planes?: { deleted_at?: string | null }[] | null
      }
    | null
    | undefined
  if (!c) return null
  return {
    tipo: c.kind ?? '',
    anulada: c.voided === true,
    borrada: c.deleted_at != null,
    comercio: c.merchant_name ?? null,
    nota: c.note ?? null,
    id: c.id,
    monto: c.amount == null ? undefined : Number(c.amount),
    devoluciones: hijasDe(c.devoluciones),
    diferida: Array.isArray(c.planes) ? c.planes.some((p) => p.deleted_at == null) : undefined,
  }
}

/**
 * A refund (devolución): a live income whose `reversal_of` points to a live
 * expense, the purchase. An income pointing to a voided or deleted row is a
 * correction of the three-groups migration and stays ordinary income. Same
 * rule as the phone's `sqlEsDevolucion`; it is the only way the web asks it.
 */
export function esDevolucion(m: {
  tipo: string
  anulado?: boolean
  /** Only rows of an embed can come deleted; the queries leave the rest out. */
  borrado?: boolean
  reversa?: CompraDevuelta | null
}): boolean {
  const c = m.reversa
  return m.tipo === 'income' && m.anulado !== true && m.borrado !== true && !!c && c.tipo === 'expense' && !c.anulada && !c.borrada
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
  if (cambiaCategoria(original, editado)) {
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

/** The live refunds among [hijas], the rows pointing to [compra]: asked with [esDevolucion], never another way. */
function devolucionesVivas(compra: CompraDevuelta, hijas: HijaDeCompra[] | undefined): HijaDeCompra[] {
  return (hijas ?? []).filter((h) => esDevolucion({ tipo: h.tipo, anulado: h.anulada, borrado: h.borrada, reversa: compra }))
}

const sumaDe = (hs: HijaDeCompra[]) => hs.reduce((s, h) => s + h.monto, 0)

/** How much of a purchase its live refunds gave back; 0 for anything else. */
export function devueltoDe(m: FilaDeMovimiento): number {
  // The list holds live rows only: this one is not voided nor deleted.
  const comoCompra: CompraDevuelta = { tipo: m.tipo, anulada: false, borrada: false, comercio: m.comercio, nota: m.nota }
  return sumaDe(devolucionesVivas(comoCompra, m.devoluciones))
}

/**
 * The most a refund can be: its purchase's amount minus the purchase's
 * other live refunds. `null` when it is not a refund or the purchase's
 * amount is unknown.
 */
export function topeDeDevolucion(m: FilaDeMovimiento): number | null {
  const compra = m.reversa
  if (!esDevolucion(m) || !compra || compra.monto == null) return null
  const otras = devolucionesVivas(compra, compra.devoluciones).filter((h) => h.id !== m.id)
  return compra.monto - sumaDe(otras)
}

/**
 * Whether a correction changes the category. The form keeps "no category"
 * as `''` and the row as `null`: both sides are normalized, or a row
 * without category always looks changed.
 */
function cambiaCategoria(original: FilaDeMovimiento, editado: Edicion): boolean {
  return (editado.categoriaId || null) !== (original.categoriaId || null)
}

/** Whether [m] lives in a credit card account. */
function enTarjeta(m: FilaDeMovimiento, cuentas: Cuenta[]): boolean {
  return cuentas.find((c) => c.id === m.cuentaId)?.tipo === 'credit_card'
}

export const SOLO_MONTO_FECHA_Y_NOTA = 'En una devolución solo se corrigen el monto, la fecha y la nota.'
export const CUENTA_DE_COMPRA_CON_DEVOLUCIONES = 'Esta compra tiene devoluciones: no puede cambiar de cuenta.'
/**
 * A card refund's amount, date or deletion: the phone guards the card's
 * closed statements (a refund inside one would unbalance it) and the server
 * does not watch income, so the web leaves them to the phone.
 */
export const DEVOLUCION_EN_TARJETA = 'Corrige esta devolución desde el celular.'
/** The same rule as [DEVOLUCION_EN_TARJETA], worded for a deletion. */
export const BORRAR_DEVOLUCION_EN_TARJETA = 'Borra esta devolución desde el celular.'
export const CATEGORIA_DE_COMPRA_CON_DEVOLUCIONES =
  'Esta compra tiene devoluciones: cambia su categoría desde el celular, que también se la cambia a ellas.'

/**
 * Why a correction cannot be saved, or `null` when it can. The server
 * functions do not know refunds, so the web keeps the design's rules
 * (devoluciones, «Ediciones»): a refund only changes amount (up to what is
 * left to give back, all of it for a deferred purchase), date and note; a
 * purchase with live refunds keeps its account and category, and its
 * amount cannot go below what was given back. A card refund changes amount
 * and date only from the phone ([DEVOLUCION_EN_TARJETA]).
 */
export function problemaDeCorreccion(original: FilaDeMovimiento, editado: Edicion, cuentas: Cuenta[]): string | null {
  const limpio = (t: string | null | undefined) => (t ?? '').trim().replace(/\s+/g, ' ')
  if (esDevolucion(original)) {
    const comercioCambia = editado.comercio !== undefined && limpio(editado.comercio) !== limpio(original.comercio)
    if (cambiaCategoria(original, editado) || editado.cuentaId !== original.cuentaId || comercioCambia) {
      return SOLO_MONTO_FECHA_Y_NOTA
    }
    const cambiaMontoOFecha = editado.monto !== original.monto || editado.dia !== diaDe(original.fecha)
    if (cambiaMontoOFecha && enTarjeta(original, cuentas)) return DEVOLUCION_EN_TARJETA
    if (original.reversa?.diferida && original.reversa.monto != null && editado.monto !== original.reversa.monto) {
      return 'Una compra diferida solo se puede devolver completa'
    }
    const tope = topeDeDevolucion(original)
    if (tope !== null && editado.monto > tope) {
      return `La devolución no puede pasar de lo que falta por devolver (${dinero(tope)})`
    }
    return null
  }
  const devuelto = devueltoDe(original)
  if (devuelto <= 0) return null
  if (editado.cuentaId !== original.cuentaId) return CUENTA_DE_COMPRA_CON_DEVOLUCIONES
  if (cambiaCategoria(original, editado)) return CATEGORIA_DE_COMPRA_CON_DEVOLUCIONES
  if (editado.monto < devuelto) return `El monto no puede bajar de lo devuelto (${dinero(devuelto)})`
  return null
}

/**
 * Why a movement cannot be deleted from the web, or `null` when it can: a
 * purchase with live refunds goes after them; the full refund of a
 * deferred purchase is deleted from the phone, which turns the plan back on;
 * so is any card refund ([BORRAR_DEVOLUCION_EN_TARJETA]).
 */
export function problemaDeBorrado(m: FilaDeMovimiento, cuentas: Cuenta[]): string | null {
  if (devueltoDe(m) > 0) return 'Primero borra sus devoluciones'
  if (esDevolucion(m) && m.reversa?.diferida && m.monto === m.reversa.monto) {
    return 'Borra esta devolución desde el celular: también vuelve a activar las cuotas de la compra.'
  }
  if (esDevolucion(m) && enTarjeta(m, cuentas)) return BORRAR_DEVOLUCION_EN_TARJETA
  return null
}
