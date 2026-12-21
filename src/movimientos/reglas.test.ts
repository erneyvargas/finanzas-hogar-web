import { describe, expect, it } from 'vitest'
import { diaDe } from '../tablero/calculo'
import {
  ErrorDelServidor,
  cambiosDe,
  categoriasPara,
  compraDe,
  devueltoDe,
  problemaDeBorrado,
  problemaDeCorreccion,
  topeDeDevolucion,
  cuentaComoIngreso,
  cuentasPara,
  esDevolucion,
  fechaParaServidor,
  gastoNeto,
  tituloDeDevolucion,
  masUsadas,
  rutaDeCategoria,
  traducirError,
  type CategoriaDeMovimiento,
  type Cuenta,
  type Edicion,
  type FilaDeMovimiento,
} from './reglas'

const cuentas: Cuenta[] = [
  { id: 'efe', nombre: 'Efectivo', tipo: 'cash', viva: true },
  { id: 'tc', nombre: 'Master Card BBVA', tipo: 'credit_card', viva: true },
  { id: 'aho', nombre: 'Ahorros', tipo: 'savings', viva: true },
  { id: 'vieja', nombre: 'Vieja', tipo: 'debit', viva: false },
  { id: 'prestamo', nombre: 'Préstamo', tipo: 'loan', viva: true },
]

const categorias: CategoriaDeMovimiento[] = [
  { id: 'hogar', nombre: 'Hogar', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'musgo', viva: true },
  { id: 'mercado', nombre: 'Mercado', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
  { id: 'frutas', nombre: 'Frutas y verduras', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: true },
  { id: 'carnes', nombre: 'Carnes', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: false },
  { id: 'sueldo', nombre: 'Sueldo', tipo: 'income', nivel: 'subcategory', padreId: null, color: null, viva: true },
]

function fila(parcial: Partial<FilaDeMovimiento>): FilaDeMovimiento {
  return {
    id: 'm1', tipo: 'expense', monto: 5000, fecha: '2026-10-24T20:00:00Z', cuentaId: 'tc',
    categoriaId: 'frutas', rubroId: 'hogar', comercio: 'Aguacate', nota: null, ...parcial,
  }
}

describe('accounts offered for a movement', () => {
  it('an expense goes out of cash, debit, wallet, voucher or credit card accounts that are alive', () => {
    expect(cuentasPara('expense', cuentas).map((c) => c.id)).toEqual(['efe', 'tc'])
  })

  it('an income goes into cash, savings and the other income accounts, never a credit card', () => {
    expect(cuentasPara('income', cuentas).map((c) => c.id)).toEqual(['efe', 'aho'])
  })

  it('the most used are the accounts that appear most in the movements of that kind', () => {
    const movs = [
      fila({ cuentaId: 'tc' }), fila({ cuentaId: 'efe' }), fila({ cuentaId: 'efe' }),
      fila({ cuentaId: 'aho', tipo: 'income' }), fila({ cuentaId: 'aho', tipo: 'income' }),
      fila({ cuentaId: 'aho', tipo: 'income' }),
    ]
    expect(masUsadas(movs, 'expense', cuentasPara('expense', cuentas))).toEqual(['efe', 'tc'])
  })
})

describe('categories', () => {
  it('offers only live subcategories of the kind', () => {
    expect(categoriasPara('expense', categorias).map((c) => c.id)).toEqual(['frutas'])
  })

  it('names a category with its whole path', () => {
    expect(rutaDeCategoria('frutas', categorias)).toEqual({
      texto: 'Hogar › Mercado › Frutas y verduras',
      color: 'musgo',
    })
  })
})

describe('dates', () => {
  it('sends the chosen Bogotá day at the time of day of the reference', () => {
    // 20:30 UTC is 15:30 in Bogotá.
    expect(fechaParaServidor('2026-10-25', new Date('2026-10-28T20:30:05Z'))).toBe(
      '2026-10-25T15:30:05-05:00',
    )
  })
})

describe('changes of a correction', () => {
  const original = fila({})
  const igual = { monto: 5000, categoriaId: 'frutas', cuentaId: 'tc', dia: '2026-10-24', nota: '' }

  it('without changes there is nothing to call', () => {
    expect(cambiosDe(original, igual)).toEqual([])
  })

  it('each changed field calls only its function', () => {
    expect(cambiosDe(original, { ...igual, monto: 6000, nota: 'Para el desayuno' })).toEqual([
      { funcion: 'cambiar_monto', params: { p_id: 'm1', p_amount: 6000 } },
      { funcion: 'cambiar_nota', params: { p_id: 'm1', p_note: 'Para el desayuno' } },
    ])
    expect(cambiosDe(original, { ...igual, categoriaId: 'otra', cuentaId: 'efe', dia: '2026-10-20' })).toEqual([
      { funcion: 'cambiar_categoria', params: { p_id: 'm1', p_category_id: 'otra' } },
      { funcion: 'cambiar_cuenta', params: { p_id: 'm1', p_account_id: 'efe' } },
      { funcion: 'cambiar_fecha', params: { p_id: 'm1', p_occurred_at: '2026-10-20T15:00:00-05:00' } },
    ])
  })

  it('the merchant, when part of the correction, compares and goes as the server keeps it', () => {
    // Without a merchant: blank stays as it is, a name is trimmed and its spaces collapsed.
    const sinComercio = fila({ comercio: null })
    expect(cambiosDe(sinComercio, { ...igual, comercio: '   ' })).toEqual([])
    expect(cambiosDe(sinComercio, { ...igual, comercio: ' Koaj   Centro ' })).toEqual([
      { funcion: 'cambiar_comercio', params: { p_id: 'm1', p_merchant_name: 'Koaj Centro' } },
    ])
    const conComercio = fila({ comercio: 'Koaj Centro' })
    expect(cambiosDe(conComercio, { ...igual, comercio: 'Koaj  Centro' })).toEqual([])
    expect(cambiosDe(conComercio, { ...igual, comercio: '' })).toEqual([
      { funcion: 'cambiar_comercio', params: { p_id: 'm1', p_merchant_name: null } },
    ])
  })
})

describe('server errors', () => {
  it('a failed fetch is told apart as no network; other failures stay generic', () => {
    expect(traducirError({ message: 'TypeError: Failed to fetch' }).codigo).toBe('sin_red')
    expect(traducirError({ message: 'Load failed' }).codigo).toBe('sin_red')
    expect(traducirError({ code: '500', message: 'Failed to fetch' }).codigo).toBeNull()
    expect(traducirError({}).codigo).toBeNull()
  })

  it('a rule of the server keeps its message and its code', () => {
    const e = traducirError({ code: 'P0001', message: 'No te alcanza el saldo.', details: 'saldo_insuficiente' })
    expect(e).toBeInstanceOf(ErrorDelServidor)
    expect(e.message).toBe('No te alcanza el saldo.')
    expect(e.codigo).toBe('saldo_insuficiente')
  })

  it('a possible duplicate carries the twin', () => {
    const e = traducirError({
      code: 'P0001',
      message: 'Ya registraste «Bus» ese día.',
      details: 'posible_duplicado',
      hint: '{"movimiento_id":"t9","fecha":"2026-10-27T13:00:00Z","comercio":"Bus"}',
    })
    expect(e.duplicado).toEqual({ movimientoId: 't9', fecha: '2026-10-27T13:00:00Z', comercio: 'Bus' })
  })

  it('anything else shows a plain message without technical details', () => {
    const e = traducirError({ code: '42501', message: 'permission denied for table transactions' })
    expect(e.codigo).toBeNull()
    expect(e.message).toBe('No se pudo guardar. Intenta de nuevo en un momento.')
  })

  it('a duplicate key keeps the plain message and is marked ya_existe', () => {
    const e = traducirError({ code: '23505', message: 'duplicate key value violates unique constraint' })
    expect(e.codigo).toBe('ya_existe')
    expect(e.message).toBe('No se pudo guardar. Intenta de nuevo en un momento.')
  })
})

describe('refunds (devoluciones)', () => {
  const tv = { tipo: 'expense', anulada: false, borrada: false, comercio: 'TV', nota: null }
  const devolucion = (parcial: Partial<FilaDeMovimiento> = {}) =>
    fila({ id: 'd1', tipo: 'income', monto: 300000, comercio: 'TV', reversa: tv, ...parcial })

  it('an income whose reversal_of points to a live expense is a refund', () => {
    expect(esDevolucion(devolucion())).toBe(true)
  })

  it('a migration correction pointing to a voided or deleted original stays income', () => {
    expect(esDevolucion(devolucion({ reversa: { ...tv, anulada: true } }))).toBe(false)
    expect(esDevolucion(devolucion({ reversa: { ...tv, borrada: true } }))).toBe(false)
    expect(cuentaComoIngreso(devolucion({ reversa: { ...tv, anulada: true } }))).toBe(true)
  })

  it('only an income pointing to an expense is a refund', () => {
    expect(esDevolucion(devolucion({ reversa: { ...tv, tipo: 'income' } }))).toBe(false)
    expect(esDevolucion(devolucion({ tipo: 'expense' }))).toBe(false)
    expect(esDevolucion(devolucion({ reversa: null }))).toBe(false)
    expect(esDevolucion(fila({ tipo: 'income' }))).toBe(false)
  })

  it('a refund subtracts from spending and never counts as income', () => {
    expect(gastoNeto(devolucion())).toBe(-300000)
    expect(cuentaComoIngreso(devolucion())).toBe(false)
    expect(gastoNeto(fila({ monto: 5000 }))).toBe(5000)
    expect(gastoNeto(fila({ tipo: 'income' }))).toBe(0)
    expect(cuentaComoIngreso(fila({ tipo: 'income' }))).toBe(true)
  })

  it('is listed as «Devolución · {purchase title}»', () => {
    expect(tituloDeDevolucion(devolucion({ nota: 'Llegó rayado' }), categorias)).toBe('Devolución · TV')
    // Without a merchant: the purchase note, then its category.
    expect(tituloDeDevolucion(devolucion({ reversa: { ...tv, comercio: null, nota: 'Nevera' } }), categorias)).toBe('Devolución · Nevera')
    expect(tituloDeDevolucion(devolucion({ reversa: { ...tv, comercio: null } }), categorias)).toBe('Devolución · Frutas y verduras')
    expect(tituloDeDevolucion(fila({}), categorias)).toBeNull()
  })

  it('reads the embedded purchase as PostgREST returns it', () => {
    expect(compraDe({ kind: 'expense', voided: false, deleted_at: null, merchant_name: 'TV', note: null })).toEqual(tv)
    expect(compraDe([{ kind: 'expense', voided: null, deleted_at: '2026-12-01', merchant_name: null, note: 'x' }])).toEqual({
      tipo: 'expense', anulada: false, borrada: true, comercio: null, nota: 'x',
    })
    expect(compraDe(null)).toBeNull()
  })
})

describe('correcting and deleting refunds and refunded purchases', () => {
  const hija = (id: string, monto: number, o: Partial<{ tipo: string; anulada: boolean; borrada: boolean }> = {}) => ({
    id, monto, tipo: 'income', anulada: false, borrada: false, ...o,
  })
  // The TV: $4.000.000 on the card, $900.000 already given back by another refund.
  const compraDelTv = { tipo: 'expense', anulada: false, borrada: false, comercio: 'TV', nota: null, id: 'tv', monto: 4000000 }
  const devolucion = (parcial: Partial<FilaDeMovimiento> = {}) =>
    fila({
      id: 'd1', tipo: 'income', monto: 300000, comercio: 'TV', cuentaId: 'efe',
      reversa: { ...compraDelTv, devoluciones: [hija('d1', 300000), hija('d0', 600000)] },
      ...parcial,
    })
  const editar = (f: FilaDeMovimiento, cambio: Partial<Edicion> = {}): Edicion => ({
    monto: f.monto, categoriaId: f.categoriaId ?? '', cuentaId: f.cuentaId, dia: diaDe(f.fecha), nota: f.nota ?? '', ...cambio,
  })

  it('a refund is capped at the purchase minus its other live refunds', () => {
    expect(topeDeDevolucion(devolucion())).toBe(3400000)
    // A voided, deleted or non-income row pointing to the purchase is not a refund.
    const conRuido = devolucion({
      reversa: { ...compraDelTv, devoluciones: [hija('d1', 300000), hija('d0', 600000), hija('x', 100, { anulada: true }), hija('y', 100, { borrada: true }), hija('z', 100, { tipo: 'expense' })] },
    })
    expect(topeDeDevolucion(conRuido)).toBe(3400000)
    expect(topeDeDevolucion(fila({}))).toBeNull()
  })

  it('a refund above the cap is refused with the amount still to give back', () => {
    const d = devolucion()
    expect(problemaDeCorreccion(d, editar(d, { monto: 3500000 }), cuentas)).toBe(
      'La devolución no puede pasar de lo que falta por devolver ($3.400.000)',
    )
    expect(problemaDeCorreccion(d, editar(d, { monto: 3400000, nota: 'Otra', dia: '2026-10-25' }), cuentas)).toBeNull()
  })

  it('a refund cannot change category, account or merchant', () => {
    const d = devolucion()
    expect(problemaDeCorreccion(d, editar(d, { categoriaId: 'sueldo' }), cuentas)).toBe('En una devolución solo se corrigen el monto, la fecha y la nota.')
    expect(problemaDeCorreccion(d, editar(d, { cuentaId: 'aho' }), cuentas)).toBe('En una devolución solo se corrigen el monto, la fecha y la nota.')
    expect(problemaDeCorreccion(d, editar(d, { comercio: 'Otro' }), cuentas)).toBe('En una devolución solo se corrigen el monto, la fecha y la nota.')
  })

  it('the refund of a deferred purchase stays full', () => {
    const d = devolucion({ monto: 4000000, reversa: { ...compraDelTv, diferida: true, devoluciones: [hija('d1', 4000000)] } })
    expect(problemaDeCorreccion(d, editar(d, { monto: 3000000 }), cuentas)).toBe('Una compra diferida solo se puede devolver completa')
    expect(problemaDeCorreccion(d, editar(d, { nota: 'Garantía' }), cuentas)).toBeNull()
  })

  it('a purchase with live refunds keeps its account and category, and its amount cannot go below them', () => {
    const tv = fila({ id: 'tv', monto: 4000000, comercio: 'TV', devoluciones: [hija('d1', 300000), hija('d0', 600000), hija('x', 5, { borrada: true })] })
    expect(devueltoDe(tv)).toBe(900000)
    expect(problemaDeCorreccion(tv, editar(tv, { cuentaId: 'efe' }), cuentas)).toBe('Esta compra tiene devoluciones: no puede cambiar de cuenta.')
    expect(problemaDeCorreccion(tv, editar(tv, { categoriaId: 'carnes' }), cuentas)).toBe(
      'Esta compra tiene devoluciones: cambia su categoría desde el celular, que también se la cambia a ellas.',
    )
    expect(problemaDeCorreccion(tv, editar(tv, { monto: 800000 }), cuentas)).toBe('El monto no puede bajar de lo devuelto ($900.000)')
    expect(problemaDeCorreccion(tv, editar(tv, { monto: 900000, comercio: 'Televisor' }), cuentas)).toBeNull()
  })

  it('a purchase with live refunds is not deleted; one whose refunds are gone is', () => {
    expect(problemaDeBorrado(fila({ devoluciones: [hija('d1', 300000)] }), cuentas)).toBe('Primero borra sus devoluciones')
    expect(problemaDeBorrado(fila({ devoluciones: [hija('d1', 300000, { borrada: true })] }), cuentas)).toBeNull()
  })

  it('the full refund of a deferred purchase is deleted from the phone, which turns its plan back on', () => {
    const d = devolucion({ monto: 4000000, reversa: { ...compraDelTv, diferida: true } })
    expect(problemaDeBorrado(d, cuentas)).toBe('Borra esta devolución desde el celular: también vuelve a activar las cuotas de la compra.')
    expect(problemaDeBorrado(devolucion(), cuentas)).toBeNull()
  })

  it('ordinary corrections and deletes are unchanged', () => {
    const m = fila({})
    const cambio = editar(m, { monto: 7000, categoriaId: 'carnes', cuentaId: 'efe', comercio: 'Otro' })
    expect(problemaDeCorreccion(m, cambio, cuentas)).toBeNull()
    expect(problemaDeBorrado(m, cuentas)).toBeNull()
    expect(cambiosDe(m, cambio).map((l) => l.funcion)).toEqual(['cambiar_categoria', 'cambiar_cuenta', 'cambiar_monto', 'cambiar_comercio'])
    // An income pointing to a voided original (a migration correction) is ordinary too.
    const correccion = devolucion({ reversa: { ...compraDelTv, anulada: true } })
    expect(problemaDeCorreccion(correccion, editar(correccion, { monto: 9000000, cuentaId: 'efe' }), cuentas)).toBeNull()
  })

  it('a card refund changes amount and date only from the phone, which guards the closed statements', () => {
    const d = devolucion({ cuentaId: 'tc' })
    expect(problemaDeCorreccion(d, editar(d, { monto: 200000 }), cuentas)).toBe('Corrige esta devolución desde el celular.')
    expect(problemaDeCorreccion(d, editar(d, { dia: '2026-10-25' }), cuentas)).toBe('Corrige esta devolución desde el celular.')
    expect(problemaDeCorreccion(d, editar(d, { nota: 'Garantía' }), cuentas)).toBeNull()
    expect(problemaDeBorrado(d, cuentas)).toBe('Corrige esta devolución desde el celular.')
    // A refund on any other account keeps its web corrections.
    const enEfectivo = devolucion()
    expect(problemaDeCorreccion(enEfectivo, editar(enEfectivo, { monto: 200000, dia: '2026-10-25' }), cuentas)).toBeNull()
    expect(problemaDeBorrado(enEfectivo, cuentas)).toBeNull()
  })

  it('a refund or refunded purchase without category still corrects its note', () => {
    const d = devolucion({ categoriaId: null })
    expect(problemaDeCorreccion(d, editar(d, { nota: 'Garantía' }), cuentas)).toBeNull()
    expect(cambiosDe(d, editar(d, { nota: 'Garantía' })).map((l) => l.funcion)).toEqual(['cambiar_nota'])
    const tv = fila({ id: 'tv', categoriaId: null, monto: 4000000, devoluciones: [hija('d1', 300000)] })
    expect(problemaDeCorreccion(tv, editar(tv, { nota: 'Garantía' }), cuentas)).toBeNull()
    expect(cambiosDe(tv, editar(tv, { nota: 'Garantía' })).map((l) => l.funcion)).toEqual(['cambiar_nota'])
  })

  it('reads the purchase amount, its refunds and its plan from the embed', () => {
    expect(
      compraDe({
        id: 'tv', kind: 'expense', voided: false, deleted_at: null, merchant_name: 'TV', note: null, amount: '4000000',
        devoluciones: [{ id: 'd1', amount: 300000, kind: 'income', voided: false, deleted_at: null }],
        planes: [{ id: 'p1', deleted_at: null }],
      }),
    ).toEqual({ ...compraDelTv, diferida: true, devoluciones: [hija('d1', 300000)] })
    expect(compraDe({ kind: 'expense', voided: false, deleted_at: null, planes: [{ id: 'p1', deleted_at: '2026-01-01' }] })?.diferida).toBe(false)
  })
})
