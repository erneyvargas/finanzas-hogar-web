import { describe, expect, it } from 'vitest'
import { filaDePendiente, filasPendientes, movimientoDePendiente } from './pendientesEnPantalla'
import type { DatosDeMovimientos } from './reglas'

const datos: DatosDeMovimientos = {
  hogarId: 'h1',
  cuentas: [{ id: 'tc', nombre: 'Visa', tipo: 'credit_card', viva: true }],
  categorias: [
    { id: 'hogar', nombre: 'Hogar', tipo: 'expense', nivel: 'rubro', padreId: null, color: null, viva: true },
    { id: 'mercado', nombre: 'Mercado', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
    { id: 'frutas', nombre: 'Frutas', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: true },
  ],
  movimientos: [],
}
const pendiente = (params: Record<string, unknown>) => ({ id: 'p1', resumen: '', params })
const registro = {
  p_id: 'p1',
  p_kind: 'expense',
  p_amount: 12000,
  p_occurred_at: '2026-10-28T20:30:00Z',
  p_account_id: 'tc',
  p_category_id: 'frutas',
  p_merchant_name: 'Fruver',
  p_note: null,
}

describe('pending movements on screen', () => {
  it('becomes a list row with its rubro, marked not sent', () => {
    expect(filaDePendiente(pendiente(registro), datos.categorias)).toEqual({
      id: 'p1',
      tipo: 'expense',
      monto: 12000,
      fecha: '2026-10-28T20:30:00Z',
      cuentaId: 'tc',
      categoriaId: 'frutas',
      rubroId: 'hogar',
      comercio: 'Fruver',
      nota: null,
      pendiente: true,
    })
  })

  it('anything but a new expense or income is left out', () => {
    expect(filaDePendiente(pendiente({ ...registro, p_kind: 'transfer' }), datos.categorias)).toBeNull()
    expect(filaDePendiente(pendiente({ p_id: 'x' }), datos.categorias)).toBeNull()
  })

  it('once the server has it, it is not shown twice', () => {
    const conEl = { ...datos, movimientos: [{ ...filaDePendiente(pendiente(registro), datos.categorias)!, pendiente: undefined }] }
    expect(filasPendientes([pendiente(registro)], conEl)).toEqual([])
    expect(filasPendientes([pendiente(registro)], datos)).toHaveLength(1)
  })

  it('the summary counts it by rubro and level-2 category, with its account type', () => {
    const f = filaDePendiente(pendiente(registro), datos.categorias)!
    expect(movimientoDePendiente(f, datos)).toEqual({
      id: 'p1',
      tipo: 'expense',
      monto: 12000,
      fecha: '2026-10-28T20:30:00Z',
      rubroId: 'hogar',
      categoriaId: 'mercado',
      anulado: false,
      tipoDeCuenta: 'credit_card',
    })
  })
})
