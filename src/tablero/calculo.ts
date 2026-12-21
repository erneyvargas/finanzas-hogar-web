import { v5 as uuidv5 } from 'uuid'
import { esDevolucion, type CompraDevuelta } from '../movimientos/reglas'

/**
 * The month dashboard numbers, with the same rules as the phone app
 * (`lib/core/repositories/repositorios.dart`):
 *
 * - Only live movements count: not deleted (the query already filters
 *   them) and not voided.
 * - A split invoice counts each part in its own rubro, never the whole
 *   in the parent's (`sqlPlataRepartida`).
 * - The balance adjustment rubro is left out (`sqlSinAjustes`).
 * - A refund ([esDevolucion]) subtracts from its purchase's rubro in the
 *   refund's month and never counts as income (`sqlGastoNeto`).
 * - Months are Bogotá months (UTC-5, no daylight saving).
 */

export interface Movimiento {
  id: string
  tipo: string
  monto: number
  /** ISO timestamp, as Supabase returns `occurred_at`. */
  fecha: string
  rubroId: string | null
  /** The level-2 category (`category_l2_id`). */
  categoriaId: string | null
  anulado: boolean
  /** Type of the movement's account (`accounts.type`); absent when unknown. */
  tipoDeCuenta?: string | null
  /** Type of a transfer's destination account; absent when unknown. */
  tipoDeContra?: string | null
  /** The row its `reversal_of` points to; see [esDevolucion]. */
  reversa?: CompraDevuelta | null
}

/**
 * An income counts as month income only when it lands in a liquid account.
 * Income into savings, investments or receivables (the monthly yield the
 * server writes into Nu) is owned money, not available until transferred.
 * The user's words: «No suma» (phone repo, odd/tasks/rendimiento-de-ahorros.md S4).
 */
const CUENTAS_LIQUIDAS = new Set(['cash', 'debit', 'wallet', 'voucher'])
/** Whether an income into an account of [tipo] is available money; an unknown type counts. */
export const esIngresoDisponible = (tipo: string | null | undefined) => !tipo || CUENTAS_LIQUIDAS.has(tipo)
const entraADisponible = (m: Movimiento) => esIngresoDisponible(m.tipoDeCuenta)

/**
 * What a transfer saves: + from a liquid account into savings, − back from
 * savings into a liquid account, 0 otherwise. The user's words: «se deben
 * descontar los ahorros».
 */
export function ahorradoDe(m: Movimiento): number {
  if (m.tipo !== 'transfer' || m.anulado) return 0
  const liquida = (t: string | null | undefined) => !!t && CUENTAS_LIQUIDAS.has(t)
  if (m.tipoDeContra === 'savings' && liquida(m.tipoDeCuenta)) return m.monto
  if (m.tipoDeCuenta === 'savings' && liquida(m.tipoDeContra)) return -m.monto
  return 0
}

export interface Parte {
  movimientoId: string
  monto: number
  rubroId: string | null
  categoriaId: string | null
}

export interface Categoria {
  id: string
  nombre: string
  nivel: string
  /** Palette key of the phone app, such as `lavanda`. */
  color: string | null
}

export interface TotalDeRubro {
  id: string
  nombre: string
  color: string | null
  total: number
}

export interface FilaDeMatriz {
  categoria: string
  total: number
  porRubro: Record<string, number>
}

/** A level-2 category's spending in the month and in the month before. */
export interface CategoriaDelMes {
  /** The category id, or `sin-categoria`. */
  id: string
  nombre: string
  total: number
  /** The month before, up to the same day while the month runs. */
  anterior: number
  /** Palette key of a rubro (only rubros have one). */
  color?: string | null
}

export interface MesDeTendencia {
  mes: string
  total: number
  porRubro: Record<string, number>
}

export interface ResumenDelMes {
  gastado: number
  gastadoAnterior: number
  /** Day of the month the comparison stops at, when the month is still running. */
  comparadoHasta: number | null
  ingresos: number
  /** Debt payments of the month (capital and interest): money that left, not an expense line. */
  abonos: number
  /** Net moved from liquid accounts into savings this month. */
  ahorrado?: number
  /** Expense movements of the month (not parts). */
  cuantosGastos?: number
  /** Spent per day so far: up to today in a running month, else the whole month. */
  promedioDiario?: number
  /** The most expensive day of the month, as its day number and total. */
  diaMasCaro?: { dia: number; monto: number } | null
  porRubro: TotalDeRubro[]
  matriz: FilaDeMatriz[]
  /** Biggest first; only categories that spent this month. */
  porCategoria: CategoriaDelMes[]
  /** The same by rubro, with its color: what the «Por rubro» card shows. */
  porRubroDelMes: CategoriaDelMes[]
  meses: MesDeTendencia[]
  /** Name and color of every rubro in [meses], for the chart (also past months' rubros). */
  rubros?: Record<string, { nombre: string; color: string | null }>
}

/** The phone app's namespace for the adjustment categories. */
const NAMESPACE_DE_AJUSTE = 'a11e3a5d-0000-4000-8000-000000000001'

/** Same derivation as `idDelRubroDeAjuste` in the phone app. */
export function idDelRubroDeAjuste(hogarId: string): string {
  return uuidv5(`finanzas-hogar/ajuste-de-saldo/${hogarId}/rubro`, NAMESPACE_DE_AJUSTE)
}

const HORAS_DE_BOGOTA = 5

/** `YYYY-MM` of a timestamp, in Bogotá. */
export function mesDe(iso: string): string {
  const d = new Date(new Date(iso).getTime() - HORAS_DE_BOGOTA * 3600_000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** `YYYY-MM-DD` of a timestamp, in Bogotá. */
export function diaDe(iso: string | Date): string {
  return new Date(new Date(iso).getTime() - HORAS_DE_BOGOTA * 3600_000).toISOString().slice(0, 10)
}

/** `HH:MM:SS` of a timestamp, in Bogotá. */
export function horaDe(iso: string | Date): string {
  return new Date(new Date(iso).getTime() - HORAS_DE_BOGOTA * 3600_000).toISOString().slice(11, 19)
}

/** Moves a `YYYY-MM` key by [delta] months. */
export function moverMes(mes: string, delta: number): string {
  const [a, m] = mes.split('-').map(Number)
  const total = a * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** The [cuantos] months that end in [mes], oldest first. */
export function mesesHasta(mes: string, cuantos: number): string[] {
  return Array.from({ length: cuantos }, (_, i) => moverMes(mes, i - cuantos + 1))
}

/** UTC bounds of a Bogotá month, to query `occurred_at`. */
export function limitesDelMes(mes: string): { desde: string; hasta: string } {
  const inicio = (k: string) => {
    const [a, m] = k.split('-').map(Number)
    return new Date(Date.UTC(a, m - 1, 1, HORAS_DE_BOGOTA)).toISOString()
  }
  return { desde: inicio(mes), hasta: inicio(moverMes(mes, 1)) }
}

interface Linea {
  mes: string
  /** Day of the month, in Bogotá. */
  dia: number
  monto: number
  rubroId: string | null
  categoriaId: string | null
}

/**
 * Expense money split by part, without voided or adjustment lines. A
 * refund enters with its amount (or its parts) negative.
 */
function lineasDeGasto(
  movimientos: Movimiento[],
  partes: Parte[],
  ajuste: string,
): Linea[] {
  const partesDe = new Map<string, Parte[]>()
  for (const p of partes) {
    const lista = partesDe.get(p.movimientoId) ?? []
    lista.push(p)
    partesDe.set(p.movimientoId, lista)
  }

  const lineas: Linea[] = []
  for (const m of movimientos) {
    const signo = m.tipo === 'expense' && !m.anulado ? 1 : esDevolucion(m) ? -1 : 0
    if (signo === 0) continue
    const mes = mesDe(m.fecha)
    const dia = Number(diaDe(m.fecha).slice(8))
    const suyas = partesDe.get(m.id)
    const fuente = suyas?.length
      ? suyas.map((p) => ({ monto: p.monto, rubroId: p.rubroId, categoriaId: p.categoriaId }))
      : [{ monto: m.monto, rubroId: m.rubroId, categoriaId: m.categoriaId }]
    for (const f of fuente) {
      if (f.rubroId === ajuste) continue
      lineas.push({ mes, dia, ...f, monto: signo * f.monto })
    }
  }
  return lineas
}

const sumar = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export function resumenDelMes(entrada: {
  movimientos: Movimiento[]
  partes: Parte[]
  categorias: Categoria[]
  mes: string
  hogarId: string
  /** Today as `YYYY-MM-DD` in Bogotá; a running month is compared up to this day. */
  hoy?: string
}): ResumenDelMes {
  const { movimientos, partes, categorias, mes, hogarId, hoy } = entrada
  const comparadoHasta = hoy?.slice(0, 7) === mes ? Number(hoy.slice(8, 10)) : null
  const ajuste = idDelRubroDeAjuste(hogarId)
  const cat = new Map(categorias.map((c) => [c.id, c]))
  const lineas = lineasDeGasto(movimientos, partes, ajuste)
  const delMes = lineas.filter((l) => l.mes === mes)

  const rubros = new Map<string, number>()
  const filas = new Map<string, FilaDeMatriz>()
  for (const l of delMes) {
    const rubro = l.rubroId ?? 'sin-rubro'
    rubros.set(rubro, (rubros.get(rubro) ?? 0) + l.monto)
    const nombre = (l.categoriaId && cat.get(l.categoriaId)?.nombre) || 'Sin categoría'
    const fila = filas.get(nombre) ?? { categoria: nombre, total: 0, porRubro: {} }
    fila.total += l.monto
    fila.porRubro[rubro] = (fila.porRubro[rubro] ?? 0) + l.monto
    filas.set(nombre, fila)
  }

  const meses = mesesHasta(mes, 6).map((k) => {
    const porRubro: Record<string, number> = {}
    for (const l of lineas) {
      if (l.mes !== k) continue
      const rubro = l.rubroId ?? 'sin-rubro'
      porRubro[rubro] = (porRubro[rubro] ?? 0) + l.monto
    }
    return { mes: k, total: sumar(Object.values(porRubro)), porRubro }
  })

  const ingresos = sumar(
    movimientos
      .filter((m) => m.tipo === 'income' && !m.anulado && !esDevolucion(m) && m.rubroId !== ajuste && entraADisponible(m))
      .filter((m) => mesDe(m.fecha) === mes)
      .map((m) => m.monto),
  )

  const porDia = new Map<number, number>()
  for (const l of delMes) porDia.set(l.dia, (porDia.get(l.dia) ?? 0) + l.monto)
  const caro = [...porDia.entries()].sort((a, b) => b[1] - a[1])[0]
  const diasContados = comparadoHasta ?? Number(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate())
  const cuantosGastos = movimientos.filter((m) => m.tipo === 'expense' && !m.anulado && mesDe(m.fecha) === mes && m.rubroId !== ajuste).length

  const abonos = sumar(
    movimientos.filter((m) => m.tipo === 'debt_payment' && !m.anulado && mesDe(m.fecha) === mes).map((m) => m.monto),
  )

  const ahorrado = sumar(movimientos.filter((m) => mesDe(m.fecha) === mes).map(ahorradoDe))

  const delAnterior = lineas
    .filter((l) => l.mes === moverMes(mes, -1))
    .filter((l) => comparadoHasta === null || l.dia <= comparadoHasta)
  const idDe = (l: Linea) => l.categoriaId ?? 'sin-categoria'
  const porCategoria = new Map<string, CategoriaDelMes>()
  for (const l of delMes) {
    const id = idDe(l)
    const c = porCategoria.get(id) ?? {
      id,
      nombre: (l.categoriaId && cat.get(l.categoriaId)?.nombre) || 'Sin categoría',
      total: 0,
      anterior: 0,
    }
    c.total += l.monto
    porCategoria.set(id, c)
  }
  for (const l of delAnterior) {
    const c = porCategoria.get(idDe(l))
    if (c) c.anterior += l.monto
  }
  const rubroDe = (l: Linea) => l.rubroId ?? 'sin-rubro'
  const porRubroDelMes = new Map<string, CategoriaDelMes>()
  for (const l of delMes) {
    const id = rubroDe(l)
    const r = porRubroDelMes.get(id) ?? {
      id,
      nombre: (l.rubroId && cat.get(l.rubroId)?.nombre) || 'Sin rubro',
      total: 0,
      anterior: 0,
      color: (l.rubroId && cat.get(l.rubroId)?.color) || null,
    }
    r.total += l.monto
    porRubroDelMes.set(id, r)
  }
  for (const l of delAnterior) {
    const r = porRubroDelMes.get(rubroDe(l))
    if (r) r.anterior += l.monto
  }

  return {
    gastado: sumar(delMes.map((l) => l.monto)),
    gastadoAnterior: sumar(delAnterior.map((l) => l.monto)),
    comparadoHasta,
    ingresos,
    abonos,
    ahorrado,
    cuantosGastos,
    promedioDiario: diasContados > 0 ? Math.round(sumar(delMes.map((l) => l.monto)) / diasContados) : 0,
    diaMasCaro: caro ? { dia: caro[0], monto: caro[1] } : null,
    porRubro: [...rubros.entries()]
      .map(([id, total]) => ({
        id,
        nombre: cat.get(id)?.nombre ?? 'Sin rubro',
        color: cat.get(id)?.color ?? null,
        total,
      }))
      .sort((a, b) => b.total - a.total),
    matriz: [...filas.values()].sort((a, b) => b.total - a.total),
    porCategoria: [...porCategoria.values()].sort((a, b) => b.total - a.total),
    porRubroDelMes: [...porRubroDelMes.values()].sort((a, b) => b.total - a.total),
    meses,
    rubros: Object.fromEntries(
      [...new Set(meses.flatMap((m) => Object.keys(m.porRubro)))].map((id) => [
        id,
        { nombre: cat.get(id)?.nombre ?? 'Sin rubro', color: cat.get(id)?.color ?? null },
      ]),
    ),
  }
}
