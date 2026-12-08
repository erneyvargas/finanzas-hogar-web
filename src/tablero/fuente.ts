import type { SupabaseClient } from '@supabase/supabase-js'
import { cargarTablero, filasDePresupuesto, hogarDelUsuario, type DatosDelTablero } from './datos'
import { escriturasDePresupuestos } from './presupuestos'

/** Where the dashboard gets its data; tests pass a fake. */
export interface FuenteDelTablero {
  cargar(mes: string): Promise<{ hogarId: string; datos: DatosDelTablero }>
  /** Sets (amount) or removes (null) rubro budgets from [mes] on. Absent: budgets are read-only. */
  fijarPresupuestos?(mes: string, cambios: Record<string, number | null>): Promise<void>
}

/**
 * The user's household, asked once and shared by every source. A
 * failed lookup is forgotten so the next load asks again.
 */
export function hogarEnCache(sb: SupabaseClient): () => Promise<string> {
  let hogar: Promise<string> | null = null
  return () => {
    hogar ??= hogarDelUsuario(sb).catch((e: unknown) => {
      hogar = null
      throw e
    })
    return hogar
  }
}

export function fuenteDeSupabase(
  sb: SupabaseClient,
  hogar: () => Promise<string> = hogarEnCache(sb),
): FuenteDelTablero {
  return {
    async cargar(mes) {
      const hogarId = await hogar()
      return { hogarId, datos: await cargarTablero(sb, hogarId, mes) }
    },
    async fijarPresupuestos(mes, cambios) {
      const hogarId = await hogar()
      const filas = await filasDePresupuesto(sb, hogarId, mes)
      const ahora = new Date().toISOString()
      // One at a time, in order: a revived row must not meet a twin halfway.
      for (const e of escriturasDePresupuestos(hogarId, mes, cambios, filas)) {
        const { error } =
          e.tipo === 'insertar'
            ? await sb.from('budgets').insert({
                id: e.fila.id,
                household_id: hogarId,
                target_id: e.fila.rubroId,
                target_level: 'rubro',
                period_month: e.fila.periodo,
                amount: e.fila.monto,
                deleted_at: e.fila.borrado ? ahora : null,
              })
            : await sb
                .from('budgets')
                .update({ ...(e.monto !== undefined && { amount: e.monto }), deleted_at: e.borrado ? ahora : null })
                .eq('id', e.id)
        if (error) throw new Error(error.message)
      }
    },
  }
}
