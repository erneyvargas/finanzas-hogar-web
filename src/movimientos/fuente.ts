import { enlacesRecordados, recordarEnlaces } from '../core/fotosEnCache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { limitesDelMes } from '../tablero/calculo'
import { todas } from '../tablero/datos'
import { compraDe, hijasDe, SELECT_PARA_CORREGIR, traducirError, type DatosDeMovimientos, type EnlaceDeFactura, type FilaDeMovimiento, type FuncionDelServidor, type Tipo } from './reglas'

/** What `ejecutar` can call: the movements' functions, plus the receipt ones (migrations 0046 and 0047). */
export type FuncionQueSeEjecuta = FuncionDelServidor | 'registrar_movimiento_de_factura' | 'registrar_nomina_de_factura' | 'registrar_nomina_con_traslados'

/**
 * Where the movements list and panel read and write; tests pass a fake.
 * Writes go only through the server functions (migration 0041), never
 * straight to `transactions`.
 */
export interface FuenteDeMovimientos {
  cargar(mes: string): Promise<DatosDeMovimientos>
  /** `saldo_de_cuenta`; `null` when the account cannot be seen. */
  saldo(cuentaId: string): Promise<number | null>
  /** Calls a server function; rejects with an `ErrorDelServidor`. */
  ejecutar(funcion: FuncionQueSeEjecuta, params: Record<string, unknown>): Promise<void>
  /** A signed link to a movement's receipt; optional so a source without it offers no «Ver factura». */
  factura?(reciboId: string): Promise<EnlaceDeFactura>
  /**
   * Movements of every month whose merchant or note holds the text, or whose
   * account or category is one of the given; newest first, a page of at most
   * `LIMITE_DE_BUSQUEDA` from the [desde]-th one.
   */
  buscar?(consulta: ConsultaEnTodo, desde?: number): Promise<FilaDeMovimiento[]>
}

export interface ConsultaEnTodo {
  texto: string
  cuentaIds: string[]
  categoriaIds: string[]
}
export const LIMITE_DE_BUSQUEDA = 60

/** The PostgREST `or` filter for a search; `null` when nothing is left to look for. */
export function filtroDeBusqueda({ texto, cuentaIds, categoriaIds }: ConsultaEnTodo): string | null {
  // Characters that would break the filter's own syntax go.
  const limpio = texto.replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim()
  const partes: string[] = []
  if (limpio) partes.push(`merchant_name.ilike.%${limpio}%`, `note.ilike.%${limpio}%`)
  if (cuentaIds.length) partes.push(`account_id.in.(${cuentaIds.join(',')})`)
  if (categoriaIds.length) partes.push(`category_id.in.(${categoriaIds.join(',')})`)
  return partes.length ? partes.join(',') : null
}

/** The phone uploads account and category photos to this private bucket. */
export const BUCKET_DE_FOTOS = 'categorias'

/**
 * Signed links for the account and category photos, by path. The bucket is private, so
 * the stored path is useless without a signature; one that cannot be
 * signed just leaves the initials, as when there is no photo.
 */
export async function firmarFotos(sb: SupabaseClient, rutas: string[]): Promise<Map<string, string>> {
  const enlaces = new Map<string, string>()
  if (rutas.length === 0) return enlaces
  try {
    // supabase-js reports a failed fetch in `error`, without throwing.
    const { data, error } = await sb.storage.from(BUCKET_DE_FOTOS).createSignedUrls(rutas, 60 * 60 * 12)
    if (error || !data) throw error ?? new Error('Sin enlaces')
    for (const f of data) if (f.path && f.signedUrl && !f.error) enlaces.set(f.path, f.signedUrl)
    recordarEnlaces(enlaces)
  } catch {
    // No network: the last links signed. Expired or not, the service worker
    // answers them from its cache, which keys a photo by its path alone.
    const viejos = enlacesRecordados()
    for (const r of rutas) if (viejos[r] && !enlaces.has(r)) enlaces.set(r, viejos[r])
  }
  return enlaces
}

export function fuenteDeMovimientosDeSupabase(
  sb: SupabaseClient,
  hogar: () => Promise<string>,
): FuenteDeMovimientos {
  return {
    async buscar(consulta, desde = 0) {
      const filtro = filtroDeBusqueda(consulta)
      if (!filtro) return []
      const hogarId = await hogar()
      const { data, error } = await sb
        .from('transactions')
        .select(`id, kind, amount, occurred_at, account_id, category_id, rubro_id, merchant_name, note, receipt_id, ${SELECT_PARA_CORREGIR}`)
        .eq('household_id', hogarId)
        .is('deleted_at', null)
        .not('voided', 'is', true)
        .in('kind', ['expense', 'income'])
        .or(filtro)
        .order('occurred_at', { ascending: false })
        // Same date, by id: pages that do not overlap.
        .order('id')
        .range(desde, desde + LIMITE_DE_BUSQUEDA - 1)
      if (error) throw error
      return (data ?? []).map((m) => ({
        id: m.id,
        tipo: m.kind as Tipo,
        monto: Number(m.amount),
        fecha: m.occurred_at,
        cuentaId: m.account_id,
        categoriaId: m.category_id,
        rubroId: m.rubro_id,
        comercio: m.merchant_name,
        nota: m.note,
        reciboId: m.receipt_id ?? null,
        reversa: compraDe(m.reversa),
        devoluciones: hijasDe(m.devoluciones),
      }))
    },
    async cargar(mes) {
      const hogarId = await hogar()
      const { desde, hasta } = limitesDelMes(mes)
      const [movs, cuentas, usados, cats] = await Promise.all([
        todas((a, b) =>
          sb
            .from('transactions')
            .select(`id, kind, amount, occurred_at, account_id, category_id, rubro_id, merchant_name, note, receipt_id, ${SELECT_PARA_CORREGIR}`)
            .eq('household_id', hogarId)
            .is('deleted_at', null)
            .not('voided', 'is', true)
            .in('kind', ['expense', 'income'])
            .gte('occurred_at', desde)
            .lt('occurred_at', hasta)
            .order('occurred_at', { ascending: false })
            .range(a, b),
        ),
        todas((a, b) =>
          sb
            .from('accounts')
            .select('id, name, type, archived, deleted_at, image_path')
            .eq('household_id', hogarId)
            .order('name')
            .range(a, b),
        ),
        // The last 1000 movements, as the phone's suggestions read them;
        // the app-written 4x1000 is not a text to suggest.
        sb
          .from('transactions')
          .select('kind, merchant_name, note, category_id, occurred_at, amount, account_id')
          .eq('household_id', hogarId)
          .is('deleted_at', null)
          .not('voided', 'is', true)
          .is('gmf_of', null)
          .in('kind', ['expense', 'income'])
          .order('occurred_at', { ascending: false })
          .limit(1000)
          .then(({ data }) => data ?? []),
        todas((a, b) =>
          sb
            .from('categories')
            .select('id, name, kind, level, parent_id, color, archived, deleted_at, image_path, sort_order, icon')
            .eq('household_id', hogarId)
            .order('name')
            .range(a, b),
        ),
      ])
      const fotos = await firmarFotos(
        sb,
        [...cuentas, ...cats].map((c) => c.image_path).filter((r): r is string => !!r),
      )
      return {
        hogarId,
        movimientos: movs.map((m) => ({
          id: m.id,
          tipo: m.kind as Tipo,
          monto: Number(m.amount),
          fecha: m.occurred_at,
          cuentaId: m.account_id,
          categoriaId: m.category_id,
          rubroId: m.rubro_id,
          comercio: m.merchant_name,
          nota: m.note,
          reciboId: m.receipt_id ?? null,
          reversa: compraDe(m.reversa),
          devoluciones: hijasDe(m.devoluciones),
        })),
        historial: usados.map((u) => ({
          tipo: u.kind as Tipo,
          comercio: u.merchant_name,
          nota: u.note,
          categoriaId: u.category_id,
          fecha: u.occurred_at,
          monto: Number(u.amount),
          cuentaId: u.account_id,
        })),
        cuentas: cuentas.map((c) => ({
          id: c.id,
          nombre: c.name,
          tipo: c.type,
          viva: c.archived !== true && c.deleted_at == null,
          foto: c.image_path ? (fotos.get(c.image_path) ?? null) : null,
        })),
        categorias: cats.map((c) => ({
          id: c.id,
          nombre: c.name,
          tipo: c.kind,
          nivel: c.level,
          padreId: c.parent_id,
          color: c.color,
          viva: c.archived !== true && c.deleted_at == null,
          foto: c.image_path ? (fotos.get(c.image_path) ?? null) : null,
          orden: c.sort_order ?? null,
          icono: c.icon ?? null,
        })),
      }
    },

    async saldo(cuentaId) {
      const { data, error } = await sb.rpc('saldo_de_cuenta', { p_account_id: cuentaId })
      if (error || data == null) return null
      return Number(data)
    },

    async ejecutar(funcion, params) {
      let respuesta
      try {
        respuesta = await sb.rpc(funcion, params)
      } catch (e) {
        throw traducirError({ message: e instanceof Error ? e.message : null })
      }
      if (respuesta.error) throw traducirError(respuesta.error)
    },

    async factura(reciboId) {
      const { data, error } = await sb.from('receipts').select('storage_path').eq('id', reciboId).single()
      if (error || !data?.storage_path) throw new Error(error?.message ?? 'Sin archivo')
      const firmado = await sb.storage.from('receipts').createSignedUrl(data.storage_path, 60 * 10)
      if (firmado.error) throw new Error(firmado.error.message)
      return { url: firmado.data.signedUrl, pdf: data.storage_path.toLowerCase().endsWith('.pdf') }
    },
  }
}
