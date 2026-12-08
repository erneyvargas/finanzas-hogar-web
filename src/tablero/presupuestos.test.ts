import { describe, expect, it } from 'vitest'
import { escriturasDePresupuestos, idDeLapida, presupuestosDelMes, type FilaDePresupuesto } from './presupuestos'

const fila = (id: string, rubroId: string, periodo: string, monto: number, borrado = false): FilaDePresupuesto => ({
  id,
  rubroId,
  periodo,
  monto,
  borrado,
})
const ids = () => {
  let n = 0
  return () => `n${++n}`
}

describe('presupuestosDelMes', () => {
  it('carries the latest budget forward, never back', () => {
    const filas = [fila('a', 'hogar', '2026-08-01', 100), fila('b', 'hogar', '2026-10-01', 200)]
    expect(presupuestosDelMes(filas, '2026-07')).toEqual({})
    expect(presupuestosDelMes(filas, '2026-09')).toEqual({ hogar: 100 })
    expect(presupuestosDelMes(filas, '2026-10')).toEqual({ hogar: 200 })
    expect(presupuestosDelMes(filas, '2027-03')).toEqual({ hogar: 200 })
  })

  it('a removed row of a later month stops the earlier one from there on', () => {
    const filas = [fila('a', 'hogar', '2026-08-01', 100), fila('b', 'hogar', '2026-10-01', 100, true)]
    expect(presupuestosDelMes(filas, '2026-09')).toEqual({ hogar: 100 })
    expect(presupuestosDelMes(filas, '2026-11')).toEqual({})
  })

  it('within one month a live row beats a removed one, whatever the order', () => {
    const viva = fila('a', 'hogar', '2026-10-01', 300)
    const borrada = fila('b', 'hogar', '2026-10-01', 100, true)
    expect(presupuestosDelMes([viva, borrada], '2026-10')).toEqual({ hogar: 300 })
    expect(presupuestosDelMes([borrada, viva], '2026-10')).toEqual({ hogar: 300 })
  })
})

describe('escriturasDePresupuestos', () => {
  it('a new budget is a new row of the month', () => {
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: 500 }, [], ids())).toEqual([
      { tipo: 'insertar', fila: { id: 'n1', rubroId: 'hogar', periodo: '2026-10-01', monto: 500, borrado: false } },
    ])
  })

  it("changing this month's budget updates its row; the same amount writes nothing", () => {
    const filas = [fila('a', 'hogar', '2026-10-01', 500)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: 700 }, filas)).toEqual([
      { tipo: 'actualizar', id: 'a', monto: 700, borrado: false },
    ])
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: 500 }, filas)).toEqual([])
  })

  it('setting an inherited budget writes this month only, leaving the earlier one', () => {
    const filas = [fila('a', 'hogar', '2026-08-01', 500)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: 700 }, filas, ids())).toEqual([
      { tipo: 'insertar', fila: { id: 'n1', rubroId: 'hogar', periodo: '2026-10-01', monto: 700, borrado: false } },
    ])
  })

  it('setting again a removed month revives its row instead of making a twin', () => {
    const filas = [fila('a', 'hogar', '2026-10-01', 500, true)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: 600 }, filas)).toEqual([
      { tipo: 'actualizar', id: 'a', monto: 600, borrado: false },
    ])
  })

  it("removing this month's budget deletes its row", () => {
    const filas = [fila('a', 'hogar', '2026-10-01', 500)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: null }, filas)).toEqual([
      { tipo: 'actualizar', id: 'a', borrado: true },
    ])
  })

  it("removing an inherited budget writes the phone's tombstone, with an amount the table accepts", () => {
    const filas = [fila('a', 'hogar', '2026-08-01', 500)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: null }, filas)).toEqual([
      {
        tipo: 'insertar',
        fila: { id: idDeLapida('h1', 'hogar', '2026-10'), rubroId: 'hogar', periodo: '2026-10-01', monto: 500, borrado: true },
      },
    ])
  })

  it('removing what has no budget writes nothing', () => {
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: null }, [])).toEqual([])
    const quitado = [fila('a', 'hogar', '2026-08-01', 500), fila('b', 'hogar', '2026-10-01', 500, true)]
    expect(escriturasDePresupuestos('h1', '2026-10', { hogar: null }, quitado)).toEqual([])
  })
})

describe('idDeLapida', () => {
  it("is the phone's idDeContenido: UUIDv5 (URL namespace) of «hogar|rubro|period as Dart prints it»", () => {
    // uuid.uuid5(uuid.NAMESPACE_URL, 'h1|hogar|2026-10-01 00:00:00.000') in Python.
    expect(idDeLapida('h1', 'hogar', '2026-10')).toBe('8bc8d292-47f6-5e20-a3d7-b4a5cfe5fab9')
  })
})
