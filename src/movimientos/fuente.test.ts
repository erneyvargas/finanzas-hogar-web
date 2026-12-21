import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { filtroDeBusqueda, firmarFotos, fuenteDeMovimientosDeSupabase } from './fuente'
import { esDevolucion } from './reglas'

describe('filtroDeBusqueda', () => {
  it('looks in the merchant and the note, and in the accounts and categories given', () => {
    expect(filtroDeBusqueda({ texto: 'éxito', cuentaIds: ['a1'], categoriaIds: ['c1', 'c2'] })).toBe(
      'merchant_name.ilike.%éxito%,note.ilike.%éxito%,account_id.in.(a1),category_id.in.(c1,c2)',
    )
  })

  it('drops what would break the filter, and gives null when nothing is left', () => {
    expect(filtroDeBusqueda({ texto: 'a,b (c)*', cuentaIds: [], categoriaIds: [] })).toBe(
      'merchant_name.ilike.%a b c%,note.ilike.%a b c%',
    )
    expect(filtroDeBusqueda({ texto: ' ,() ', cuentaIds: [], categoriaIds: [] })).toBeNull()
  })
})

describe('firmarFotos', () => {
  const conFirmas = (respuesta: unknown) =>
    ({ storage: { from: () => ({ createSignedUrls: async () => respuesta }) } }) as unknown as SupabaseClient

  it('keeps the links it signs, and offline (an error, not a throw) gives the kept ones', async () => {
    localStorage.removeItem('fotos-firmadas')
    const enLinea = await firmarFotos(conFirmas({ data: [{ path: 'a.jpg', signedUrl: 'https://x/a.jpg?token=1', error: null }], error: null }), ['a.jpg'])
    expect(enLinea.get('a.jpg')).toBe('https://x/a.jpg?token=1')

    const sinRed = await firmarFotos(conFirmas({ data: null, error: new Error('Failed to fetch') }), ['a.jpg', 'b.jpg'])
    expect(sinRed.get('a.jpg')).toBe('https://x/a.jpg?token=1')
    expect(sinRed.has('b.jpg')).toBe(false)
  })
})

describe('reading refunds', () => {
  it('asks for the purchase through reversal_of and keeps it on the row', async () => {
    let pedido = ''
    const cadena: Record<string, unknown> = {}
    for (const metodo of ['eq', 'is', 'not', 'in', 'or', 'order', 'range']) cadena[metodo] = () => cadena
    cadena.select = (columnas: string) => ((pedido = columnas), cadena)
    cadena.then = (listo: (r: unknown) => unknown) =>
      Promise.resolve(
        listo({
          data: [
            {
              id: 'd1', kind: 'income', amount: 300000, occurred_at: '2026-12-20T15:00:00Z', account_id: 'tc', category_id: 'tv',
              rubro_id: 'hogar', merchant_name: 'TV', note: null, receipt_id: null,
              reversa: { kind: 'expense', voided: false, deleted_at: null, merchant_name: 'TV', note: null },
              devoluciones: [{ id: 'r1', amount: 5, kind: 'income', voided: false, deleted_at: '2026-12-01' }],
            },
          ],
          error: null,
        }),
      )
    const sb = { from: () => cadena } as unknown as SupabaseClient

    const [fila] = await fuenteDeMovimientosDeSupabase(sb, async () => 'h1').buscar!({ texto: 'TV', cuentaIds: [], categoriaIds: [] })

    // The purchase (many-to-one), with its refunds and its card plan; and this row's own refunds.
    expect(pedido).toContain('reversa:reversal_of(id, kind, voided, deleted_at, merchant_name, note, amount, ')
    expect(pedido).toContain('planes:card_installment_plans!origin_transaction_id(id, deleted_at)')
    expect(pedido).toContain('devoluciones:transactions!reversal_of(id, amount, kind, voided, deleted_at)')
    expect(esDevolucion(fila)).toBe(true)
    expect(fila.devoluciones).toEqual([{ id: 'r1', tipo: 'income', monto: 5, anulada: false, borrada: true }])
  })
})
