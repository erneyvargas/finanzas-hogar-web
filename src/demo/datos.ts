/**
 * Sample sources for `npm run demo`: the whole app with made-up data and
 * no Supabase, to review a design change on a laptop or a phone width.
 * Dates are relative to today, so the demo never goes stale. Nothing is
 * written: «Guardar» waits a moment and resolves.
 */
import type { ClienteDeAuth } from '../auth/sesion'
import type { FuenteDelTablero } from '../tablero/fuente'
import { mesDe, moverMes } from '../tablero/calculo'
import { escriturasDePresupuestos, periodoDe, presupuestosDelMes, type FilaDePresupuesto } from '../tablero/presupuestos'
import type { FuenteDeMovimientos } from '../movimientos/fuente'
import type { CategoriaDeMovimiento, FilaDeMovimiento } from '../movimientos/reglas'
import type { FuenteDeCuentas } from '../cuentas/fuente'
import type { CuentaConSaldo, TipoDeCuenta } from '../cuentas/reglas'
import type { FuenteDePorVencer } from '../porvencer/fuente'
import type { Regla } from '../porvencer/reglas'
import type { FuenteDelPlan } from '../deudas/fuente'
import type { FuenteDeFacturas } from '../facturas/fuente'

const pausa = (ms = 400) => new Promise<void>((listo) => setTimeout(listo, ms))
/**
 * `?esqueleto` in the URL: the data never arrives, so each tab stays on its
 * loading shape (to compare it with the real one); `?esqueleto=inicio` also
 * holds the session, for the app shell's, and `?esqueleto=panel` only an
 * account's movements, for the account panel's.
 */
const esqueleto = new URLSearchParams(location.search).get('esqueleto')
const nunca = () => new Promise<never>(() => {})
/** `?esqueleto=panel`: everything loads but an account's movements. */
const congelarTodo = esqueleto !== null && esqueleto !== 'panel'
const dos = (n: number) => String(n).padStart(2, '0')
const hoy = new Date()
/** `YYYY-MM` of [atras] months before this one. */
const mesAtras = (atras: number) => {
  const d = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1)
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`
}
/** `YYYY-MM-DD` of today plus [dias]. */
const diaDesdeHoy = (dias: number) => {
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias)
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

/** `#salir` in the URL opens the sign-in screen instead. */
export const auth = {
  getSession: async () => {
    if (esqueleto === 'inicio') await nunca()
    return {
      data: { session: location.hash.includes('salir') ? null : { user: { email: 'demo@example.com' } } },
    }
  },
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  signInWithPassword: async () => ({ error: null }),
  signInWithOAuth: async () => ({ error: null }),
  signOut: async () => ({ error: null }),
  updateUser: async () => ({ error: null }),
} as unknown as ClienteDeAuth

const RUBROS = [
  { id: 'hogar', nombre: 'Hogar', color: 'musgo', icono: 'home' },
  { id: 'comida', nombre: 'Comida', color: 'arcilla', icono: 'restaurant' },
  { id: 'transporte', nombre: 'Transporte', color: 'anil', icono: 'directions_car' },
  { id: 'salud', nombre: 'Salud', color: 'lavanda', icono: 'medical_services' },
  { id: 'ocio', nombre: 'Ocio', color: 'mostaza', icono: 'movie' },
  { id: 'ingresos', nombre: 'Ingresos', color: 'laguna', icono: 'paid' },
]
/** [id, rubro, name, glyph, merchants]. */
const CATEGORIAS: [string, string, string, string, string[]][] = [
  ['servicios', 'hogar', 'Servicios', 'bolt', ['EPM', 'Claro']],
  ['arriendo', 'hogar', 'Arriendo', 'apartment', ['Inmobiliaria']],
  ['mercado', 'comida', 'Mercado', 'shopping_cart', ['Éxito', 'D1', 'Carulla', 'Ara']],
  ['restaurantes', 'comida', 'Restaurantes', 'lunch_dining', ['Crepes & Waffles', 'El Corral', 'Frisby']],
  ['gasolina', 'transporte', 'Gasolina', 'local_gas_station', ['Terpel', 'Primax']],
  ['taxi', 'transporte', 'Taxi', 'local_taxi', ['Uber', 'DiDi']],
  ['medicinas', 'salud', 'Medicinas', 'medication', ['Cruz Verde', 'Farmatodo']],
  ['cine', 'ocio', 'Cine', 'local_movies', ['Cine Colombia']],
  ['streaming', 'ocio', 'Suscripciones', 'subscriptions', ['Netflix', 'Spotify']],
  ['salario', 'ingresos', 'Salario', 'work', ['Empresa S.A.S.']],
]

const CUENTAS: (Partial<CuentaConSaldo> & { id: string; nombre: string; tipo: TipoDeCuenta; saldo: number })[] = [
  { id: 'banco', nombre: 'Bancolombia', tipo: 'debit', saldo: 3_850_000, principal: true, cobraGmf: true },
  { id: 'efectivo', nombre: 'Efectivo', tipo: 'cash', saldo: 240_000 },
  { id: 'nequi', nombre: 'Nequi', tipo: 'wallet', saldo: 512_300 },
  { id: 'visa', nombre: 'Visa Oro', tipo: 'credit_card', saldo: -1_320_500, cupo: 8_000_000, diaDeCorte: 15, diaDePago: 3 },
  { id: 'credito', nombre: 'Crédito vehículo', tipo: 'liability', saldo: -24_500_000 },
  { id: 'nu', nombre: 'Nu ahorro', tipo: 'savings', saldo: 6_200_000, tasaAnual: 0.0925 },
]

// A fixed seed: the same sample every time.
let semilla = 7
const azar = () => (semilla = (semilla * 9301 + 49297) % 233280) / 233280

const MOVIMIENTOS: FilaDeMovimiento[] = []
for (let atras = 5; atras >= 0; atras--) {
  const mes = mesAtras(atras)
  const ultimo = atras === 0 ? hoy.getDate() : 28
  let n = MOVIMIENTOS.length
  const mov = (m: Omit<FilaDeMovimiento, 'id' | 'rubroId'>) =>
    MOVIMIENTOS.push({ ...m, id: `m${n++}`, rubroId: CATEGORIAS.find((c) => `s-${c[0]}` === m.categoriaId)![1] })
  mov({ tipo: 'income', monto: 7_200_000, fecha: `${mes}-01T14:00:00Z`, cuentaId: 'banco', categoriaId: 's-salario', comercio: 'Empresa S.A.S.', nota: null })
  if (ultimo >= 2) mov({ tipo: 'expense', monto: 1_800_000, fecha: `${mes}-02T14:00:00Z`, cuentaId: 'banco', categoriaId: 's-arriendo', comercio: 'Inmobiliaria', nota: 'Arriendo apto' })
  // Habits, as a household has them: the same streaming every month, the same rides.
  if (ultimo >= 5) mov({ tipo: 'expense', monto: 44_900, fecha: `${mes}-05T13:00:00Z`, cuentaId: 'visa', categoriaId: 's-streaming', comercio: 'Netflix', nota: null })
  for (const dia of [3, 10, 17, 24].filter((d) => d <= ultimo)) {
    mov({ tipo: 'expense', monto: 12_000, fecha: `${mes}-${dos(dia)}T12:30:00Z`, cuentaId: 'nequi', categoriaId: 's-taxi', comercio: 'Uber', nota: null })
  }
  for (let i = 0; i < (atras === 0 ? Math.max(3, ultimo + 2) : 28); i++) {
    const [id, , , , comercios] = CATEGORIAS[Math.floor(azar() * 9)]
    if (id === 'arriendo') continue
    mov({
      tipo: 'expense',
      monto: Math.round((20 + azar() * 380) * 10) * 100,
      fecha: `${mes}-${dos(1 + Math.floor(azar() * ultimo))}T${10 + Math.floor(azar() * 10)}:15:00Z`,
      cuentaId: ['banco', 'visa', 'efectivo', 'nequi'][Math.floor(azar() * 4)],
      categoriaId: `s-${id}`,
      comercio: comercios[Math.floor(azar() * comercios.length)],
      nota: azar() > 0.75 ? 'Compra de la semana' : null,
    })
  }
}
const tipoDeCuenta = (id: string) => CUENTAS.find((c) => c.id === id)!.tipo

// The demo's budgets, kept in memory like the real table: set from the
// month before the current one, so they show carried forward.
let filasDePresupuesto: FilaDePresupuesto[] = [
  { id: 'b-hogar', rubroId: 'hogar', periodo: periodoDe(moverMes(mesDe(new Date().toISOString()), -1)), monto: 1_800_000, borrado: false },
  { id: 'b-comida', rubroId: 'comida', periodo: periodoDe(moverMes(mesDe(new Date().toISOString()), -1)), monto: 900_000, borrado: false },
]

const tableroReal: FuenteDelTablero = {
  async fijarPresupuestos(mes, cambios) {
    for (const e of escriturasDePresupuestos('demo', mes, cambios, filasDePresupuesto)) {
      if (e.tipo === 'insertar') filasDePresupuesto = [...filasDePresupuesto, e.fila]
      else
        filasDePresupuesto = filasDePresupuesto.map((f) =>
          f.id === e.id ? { ...f, monto: e.monto ?? f.monto, borrado: e.borrado } : f,
        )
    }
  },
  cargar: async (mes) => ({
    hogarId: 'demo',
    datos: {
      presupuestos: presupuestosDelMes(filasDePresupuesto, mes),
      categorias: [
        ...RUBROS.map((r) => ({ id: r.id, nombre: r.nombre, nivel: 'rubro', color: r.color })),
        ...CATEGORIAS.map(([id, , nombre]) => ({ id, nombre, nivel: 'category', color: null })),
      ],
      partes: [],
      movimientos: MOVIMIENTOS.map((m) => ({
        id: m.id,
        tipo: m.tipo,
        monto: m.monto,
        fecha: m.fecha,
        rubroId: m.rubroId,
        categoriaId: m.categoriaId!.slice(2),
        anulado: false,
        tipoDeCuenta: tipoDeCuenta(m.cuentaId),
      })),
    },
  }),
}

const CATEGORIAS_DE_MOVIMIENTO: CategoriaDeMovimiento[] = [
  ...RUBROS.map((r, orden) => ({
    id: r.id, nombre: r.nombre, tipo: r.id === 'ingresos' ? 'income' : 'expense', nivel: 'rubro',
    padreId: null, color: r.color, viva: true, icono: r.icono, orden,
  })),
  ...CATEGORIAS.flatMap(([id, rubro, nombre, icono], orden) => {
    const tipo = rubro === 'ingresos' ? 'income' : 'expense'
    return [
      { id, nombre, tipo, nivel: 'category', padreId: rubro, color: null, viva: true, icono, orden },
      // «General» is the schema's filler leaf, as in the real data.
      { id: `s-${id}`, nombre: 'General', tipo, nivel: 'subcategory', padreId: id, color: null, viva: true, icono, orden: 0 },
    ]
  }),
]

const movimientosReal: FuenteDeMovimientos = {
  cargar: async (mes) => ({
    hogarId: 'demo',
    movimientos: MOVIMIENTOS.filter((m) => m.fecha.startsWith(mes)),
    cuentas: CUENTAS.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, viva: true, foto: null })),
    categorias: CATEGORIAS_DE_MOVIMIENTO,
    historial: MOVIMIENTOS.slice(-80).map((m) => ({ tipo: m.tipo, comercio: m.comercio, nota: m.nota, categoriaId: m.categoriaId, fecha: m.fecha, monto: m.monto, cuentaId: m.cuentaId })),
  }),
  saldo: async (id) => CUENTAS.find((c) => c.id === id)?.saldo ?? null,
  buscar: async ({ texto, cuentaIds, categoriaIds }, desde = 0) => {
    await pausa()
    const t = texto.toLowerCase()
    return [...MOVIMIENTOS]
      .filter((m) => [m.comercio, m.nota].some((x) => x?.toLowerCase().includes(t)) || cuentaIds.includes(m.cuentaId) || (m.categoriaId !== null && categoriaIds.includes(m.categoriaId)))
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(desde, desde + 60)
  },
  ejecutar: async () => pausa(),
}

const cuentasReal: FuenteDeCuentas = {
  cargar: async () => ({
    hogarId: 'demo',
    cuentas: CUENTAS.map((c) => ({
      archivada: false, principal: false, foto: null, rutaDeFoto: null, cupo: null, diaDeCorte: null, diaDePago: null,
      cobraGmf: false, categoriaGmf: null, estilo: null, tasaAnual: null, ...c,
    })),
    deudas: [{ cuentaId: 'credito', cuotasPagadas: 14, cuotasTotales: 60 }],
    categoriasDeGasto: CATEGORIAS.map(([id, , nombre]) => ({ id: `s-${id}`, ruta: nombre })),
  }),
  movimientos: async (cuentaId, mes) =>
    [...MOVIMIENTOS].sort((a, b) => b.fecha.localeCompare(a.fecha)).filter((m) => m.cuentaId === cuentaId && m.fecha.startsWith(mes)).map((m) => ({
      id: m.id, tipo: m.tipo, monto: m.monto, fecha: m.fecha, cuentaId: m.cuentaId, contracuentaId: null,
      comercio: m.comercio, nota: m.nota, categoria: CATEGORIAS.find((c) => `s-${c[0]}` === m.categoriaId)?.[2] ?? null,
    })),
  saldoAl: async (cuentaId) => CUENTAS.find((c) => c.id === cuentaId)?.saldo ?? 0,
  ejecutar: async () => {
    await pausa()
    return null
  },
  subirFoto: async () => '',
  borrarFoto: async () => {},
}

const regla = (r: Partial<Regla> & Pick<Regla, 'id' | 'nombre' | 'monto' | 'proximaFecha' | 'cuentaId'>): Regla => ({
  frecuencia: 'monthly', diaDelMes: Number(r.proximaFecha.slice(8)), avisoDias: 3, categoriaId: null, color: null, ...r,
})

const porVencerReal: FuenteDePorVencer = {
  cargar: async () => ({
    hogarId: 'demo',
    reglas: [
      regla({ id: 'r1', nombre: 'Arriendo', monto: 1_800_000, proximaFecha: diaDesdeHoy(26), cuentaId: 'banco', categoriaId: 's-arriendo', color: 'musgo' }),
      regla({ id: 'r2', nombre: 'Internet Claro', monto: 115_900, proximaFecha: diaDesdeHoy(3), cuentaId: 'banco', categoriaId: 's-servicios', color: 'musgo' }),
      regla({ id: 'r3', nombre: 'Netflix', monto: 44_900, proximaFecha: diaDesdeHoy(-2), avisoDias: 2, cuentaId: 'visa', categoriaId: 's-streaming', color: 'mostaza' }),
      regla({ id: 'r4', nombre: 'EPM', monto: 287_400, proximaFecha: diaDesdeHoy(11), avisoDias: 5, cuentaId: 'banco', categoriaId: 's-servicios', color: 'musgo' }),
      regla({ id: 'r5', nombre: 'Gimnasio', monto: 99_000, proximaFecha: diaDesdeHoy(18), cuentaId: 'nequi' }),
      regla({ id: 'r6', nombre: 'Seguro del carro', monto: 1_450_000, proximaFecha: diaDesdeHoy(11), cuentaId: 'nequi', color: 'marino' }),
    ],
    tarjetas: [{ id: 'visa', nombre: 'Visa Oro', diaDePago: 3, deuda: 1_320_500, extracto: null }],
    cuentas: CUENTAS.map((c) => ({ id: c.id, nombre: c.nombre, principal: !!c.principal })),
    saldos: Object.fromEntries(CUENTAS.map((c) => [c.id, c.saldo])),
    gastos: [],
    pagosATarjetas: [],
    deudas: [],
  }),
  ejecutar: async () => {
    await pausa()
    return null
  },
}

const deudasReal: FuenteDelPlan = {
  cargar: async () => ({
    sobrante: 850_000,
    deudas: [
      { id: 'd1', nombre: 'Crédito vehículo', saldo: 24_500_000, tasaMensual: 0.0145, minimo: 780_000, cargoFijo: 45_000, capitaliza: false },
      { id: 'd2', nombre: 'Visa Oro · Nevera diferida', saldo: 2_400_000, tasaMensual: 0.022, minimo: 200_000, cargoFijo: 0, capitaliza: false },
      { id: 'd3', nombre: 'Préstamo familiar', saldo: 3_000_000, tasaMensual: 0, minimo: 250_000, cargoFijo: 0, capitaliza: false },
    ],
  }),
}

/** Uploads «work», but no receipt is ever read: the dialog ends in its error state. */
export const facturas: FuenteDeFacturas = {
  subir: async () => pausa(),
  leer: async () => pausa(),
  consultar: async () => ({ estado: 'failed', error: 'La demo no lee facturas.', ocr: null, qr: null, items: [] }),
}

/** [f] with its loading held while `?esqueleto` is in the URL. */
function congelada<F extends { cargar: (...a: never[]) => Promise<unknown> }>(f: F): F {
  if (!congelarTodo) return f
  return { ...f, cargar: (async (...a: never[]) => {
    await nunca()
    return f.cargar(...a)
  }) as F['cargar'] }
}
export const tablero = congelada(tableroReal)
export const movimientos = congelada(movimientosReal)
export const cuentas: FuenteDeCuentas =
  esqueleto === 'panel' ? { ...cuentasReal, movimientos: () => nunca() } : congelada(cuentasReal)
export const porVencer = congelada(porVencerReal)
export const deudas = congelada(deudasReal)
