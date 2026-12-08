/**
 * Merchant and note suggestions from the household's own history, with
 * the phone app's rules (`HistorialDeTextos` in
 * lib/core/finance/historial_de_textos.dart): a match starts any word,
 * case and accents are ignored, the most used come first, ties go to the
 * most recent, and what was used with the chosen category goes first.
 */

export interface TextoUsado {
  comercio: string | null
  nota: string | null
  categoriaId: string | null
  /** ISO timestamp. */
  fecha: string
  monto?: number
  cuentaId?: string
}

interface Entrada {
  /** The most recent spelling, which is the one shown. */
  texto: string
  ultima: string
  usos: number
  porCategoria: Set<string>
}

export type Indice = Map<string, Entrada>

/** Lower case, without accents, trimmed, single spaces; `null` when empty. */
export function normalizarNombre(texto: string | null | undefined): string | null {
  if (!texto) return null
  const limpio = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
  return limpio || null
}

function indexar(usados: TextoUsado[], campo: (u: TextoUsado) => string | null): Indice {
  const indice: Indice = new Map()
  for (const u of usados) {
    const texto = campo(u)?.trim()
    const clave = normalizarNombre(texto)
    if (!texto || !clave) continue
    const e = indice.get(clave) ?? { texto, ultima: u.fecha, usos: 0, porCategoria: new Set<string>() }
    e.usos += 1
    if (u.fecha >= e.ultima) {
      e.ultima = u.fecha
      e.texto = texto
    }
    if (u.categoriaId) e.porCategoria.add(u.categoriaId)
    indice.set(clave, e)
  }
  return indice
}

export function historialDeTextos(usados: TextoUsado[]): { comercios: Indice; notas: Indice } {
  return { comercios: indexar(usados, (u) => u.comercio), notas: indexar(usados, (u) => u.nota) }
}

/** Up to [limite] texts that start a word with [escrito], best first. */
export function sugerir(indice: Indice, escrito: string, categoriaId?: string | null, limite = 5): string[] {
  const buscado = normalizarNombre(escrito)
  if (!buscado) return []
  return [...indice.entries()]
    .filter(([clave]) => clave !== buscado && (clave.startsWith(buscado) || clave.includes(` ${buscado}`)))
    .map(([, e]) => e)
    .sort((a, b) => {
      if (categoriaId) {
        const enA = a.porCategoria.has(categoriaId)
        const enB = b.porCategoria.has(categoriaId)
        if (enA !== enB) return enA ? -1 : 1
      }
      if (a.usos !== b.usos) return b.usos - a.usos
      return a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0
    })
    .slice(0, limite)
    .map((e) => e.texto)
}

/**
 * For each merchant, the category it was registered with most often (ties
 * to the most recent): «Carulla» → Mercado. Keyed by the normalized name.
 */
export function categoriasPorComercio(usados: TextoUsado[]): Map<string, string> {
  const cuentas = new Map<string, Map<string, { usos: number; ultima: string }>>()
  for (const u of usados) {
    const clave = normalizarNombre(u.comercio)
    if (!clave || !u.categoriaId) continue
    const porCat = cuentas.get(clave) ?? new Map<string, { usos: number; ultima: string }>()
    const c = porCat.get(u.categoriaId) ?? { usos: 0, ultima: u.fecha }
    c.usos += 1
    if (u.fecha > c.ultima) c.ultima = u.fecha
    porCat.set(u.categoriaId, c)
    cuentas.set(clave, porCat)
  }
  const resultado = new Map<string, string>()
  for (const [clave, porCat] of cuentas) {
    let mejor: [string, { usos: number; ultima: string }] | null = null
    for (const e of porCat) {
      if (!mejor || e[1].usos > mejor[1].usos || (e[1].usos === mejor[1].usos && e[1].ultima > mejor[1].ultima)) mejor = e
    }
    if (mejor) resultado.set(clave, mejor[0])
  }
  return resultado
}

/** The amount repeated most with a merchant, when one repeats (≥2 times); ties to the latest. */
function montoRepetido(montos: { monto: number; fecha: string }[]): number | null {
  const veces = new Map<number, { n: number; ultima: string }>()
  for (const { monto, fecha } of montos) {
    const v = veces.get(monto) ?? { n: 0, ultima: fecha }
    v.n += 1
    if (fecha > v.ultima) v.ultima = fecha
    veces.set(monto, v)
  }
  let mejor: [number, { n: number; ultima: string }] | null = null
  for (const e of veces) if (!mejor || e[1].n > mejor[1].n || (e[1].n === mejor[1].n && e[1].ultima > mejor[1].ultima)) mejor = e
  return mejor && mejor[1].n >= 2 ? mejor[0] : null
}

/** «Netflix» was $44.900 every time: the amount to offer for it, if any. */
export function montoHabitual(usados: TextoUsado[], comercio: string): number | null {
  const clave = normalizarNombre(comercio)
  if (!clave) return null
  const montos = usados
    .filter((u) => typeof u.monto === 'number' && u.monto > 0 && normalizarNombre(u.comercio) === clave)
    .map((u) => ({ monto: u.monto!, fecha: u.fecha }))
  return montoRepetido(montos)
}

export interface Habito {
  /** The merchant as last written. */
  comercio: string
  categoriaId: string
  cuentaId: string
  /** The amount it repeats, or null when it changes every time. */
  monto: number | null
  usos: number
}

/**
 * What this household registers again and again: the same merchant, with
 * the same category and account, at least [minimo] times. Most used first,
 * ties to the most recent.
 */
export function habitos(usados: TextoUsado[], minimo = 3): Habito[] {
  const grupos = new Map<string, { h: Habito; ultima: string; montos: { monto: number; fecha: string }[] }>()
  for (const u of usados) {
    const clave = normalizarNombre(u.comercio)
    if (!clave || !u.categoriaId || !u.cuentaId) continue
    const k = `${clave}|${u.categoriaId}|${u.cuentaId}`
    const g = grupos.get(k) ?? {
      h: { comercio: u.comercio!.trim(), categoriaId: u.categoriaId, cuentaId: u.cuentaId, monto: null, usos: 0 },
      ultima: u.fecha,
      montos: [],
    }
    g.h.usos += 1
    if (u.fecha >= g.ultima) {
      g.ultima = u.fecha
      g.h.comercio = u.comercio!.trim()
    }
    if (typeof u.monto === 'number' && u.monto > 0) g.montos.push({ monto: u.monto, fecha: u.fecha })
    grupos.set(k, g)
  }
  return [...grupos.values()]
    .filter((g) => g.h.usos >= minimo)
    .sort((a, b) => b.h.usos - a.h.usos || (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0))
    .map((g) => ({ ...g.h, monto: montoRepetido(g.montos) }))
}
