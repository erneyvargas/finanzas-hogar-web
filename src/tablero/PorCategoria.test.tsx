import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ProveedorDeSesion, type ClienteDeAuth } from '../auth/sesion'
import type { FuenteDeMovimientos } from '../movimientos/fuente'
import type { DatosDeMovimientos } from '../movimientos/reglas'
import type { FuenteDelTablero } from './fuente'
import { escriturasDePresupuestos, presupuestosDelMes, type FilaDePresupuesto } from './presupuestos'
import { Tablero } from './Tablero'

const auth: ClienteDeAuth = {
  getSession: async () => ({ data: { session: { user: { email: 'e@example.com' } } } }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  signInWithPassword: async () => ({ error: null }),
  signInWithOAuth: async () => ({ error: null }),
  signOut: async () => ({ error: null }),
}

// The card groups by rubro (the user's words: «este quiero que sea por rubro»);
// the movements carry the level-2 category.
const categorias = [
  { id: 'hogar', nombre: 'Hogar', nivel: 'rubro', color: 'musgo' },
  { id: 'erney', nombre: 'Erney', nivel: 'rubro', color: 'lavanda' },
  { id: 'mercado', nombre: 'Mercado', nivel: 'category', color: null },
  { id: 'transporte', nombre: 'Transporte', nivel: 'category', color: null },
  { id: 'almuerzo', nombre: 'Almuerzo', nivel: 'category', color: null },
]
const exp = (id: string, monto: number, fecha: string, categoriaId: string, rubroId = 'hogar') => ({
  id, tipo: 'expense', monto, fecha, rubroId, categoriaId, anulado: false,
})
const tablero = (filas: FilaDePresupuesto[] = []) => {
  const f = {
  filas,
  fijarPresupuestos: vi.fn(async (mes: string, cambios: Record<string, number | null>) => {
    for (const e of escriturasDePresupuestos('h1', mes, cambios, f.filas, () => `nuevo-${f.filas.length}`)) {
      if (e.tipo === 'insertar') f.filas = [...f.filas, e.fila]
      else f.filas = f.filas.map((x) => (x.id === e.id ? { ...x, monto: e.monto ?? x.monto, borrado: e.borrado } : x))
    }
  }),
  cargar: vi.fn(async (mes: string) => ({
    hogarId: 'h1',
    datos: {
      movimientos: [
        exp('m1', 30000, '2026-10-03T15:00:00Z', 'mercado'),
        exp('m2', 10000, '2026-10-05T15:00:00Z', 'transporte'),
        exp('m4', 12000, '2026-10-06T17:00:00Z', 'almuerzo', 'erney'),
        exp('m3', 20000, '2026-09-03T15:00:00Z', 'mercado'),
      ],
      partes: [],
      categorias,
      presupuestos: presupuestosDelMes(f.filas, mes),
    },
  })),
  }
  return f
}

const datos: DatosDeMovimientos = {
  hogarId: 'h1',
  cuentas: [{ id: 'efe', nombre: 'Efectivo', tipo: 'cash', viva: true }],
  categorias: [
    { id: 'hogar', nombre: 'Hogar', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'musgo', viva: true },
    { id: 'mercado', nombre: 'Mercado', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
    { id: 'frutas', nombre: 'Frutas', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: true },
    { id: 'transporte', nombre: 'Transporte', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
    { id: 'bus', nombre: 'Bus', tipo: 'expense', nivel: 'subcategory', padreId: 'transporte', color: null, viva: true },
    { id: 'taxi', nombre: 'Taxi', tipo: 'expense', nivel: 'subcategory', padreId: 'transporte', color: null, viva: true },
    { id: 'erney', nombre: 'Erney', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'lavanda', viva: true },
    { id: 'almuerzo', nombre: 'Almuerzo', tipo: 'expense', nivel: 'category', padreId: 'erney', color: null, viva: true },
    { id: 'casino', nombre: 'Casino', tipo: 'expense', nivel: 'subcategory', padreId: 'almuerzo', color: null, viva: true },
  ],
  movimientos: [
    { id: 'm1', tipo: 'expense', monto: 30000, fecha: '2026-10-03T15:00:00Z', cuentaId: 'efe', categoriaId: 'frutas', rubroId: 'hogar', comercio: 'Fruver', nota: null },
    { id: 'm2', tipo: 'expense', monto: 10000, fecha: '2026-10-05T15:00:00Z', cuentaId: 'efe', categoriaId: 'bus', rubroId: 'hogar', comercio: 'Buseta', nota: null },
    { id: 'm4', tipo: 'expense', monto: 12000, fecha: '2026-10-06T17:00:00Z', cuentaId: 'efe', categoriaId: 'casino', rubroId: 'erney', comercio: 'Casino MCT', nota: null },
  ],
}

function montar(ejecutar: FuenteDeMovimientos['ejecutar'] = vi.fn(async () => {}), t: FuenteDelTablero = tablero()) {
  window.localStorage.setItem('pestana-del-tablero', 'resumen')
  const m: FuenteDeMovimientos = {
    cargar: vi.fn(async () => datos),
    saldo: vi.fn(async () => null),
    ejecutar: vi.fn(ejecutar),
  }
  render(
    <ProveedorDeSesion cliente={auth}>
      <Tablero fuente={t} movimientos={m} mesInicial="2026-10" ahora={() => new Date('2026-10-28T20:30:00Z')} />
    </ProveedorDeSesion>,
  )
  return m
}
const tarjeta = () => screen.findByRole('region', { name: 'Por rubro' })

describe('the Por rubro card', () => {
  it('lists each rubro with its amount, share of the month and change against the month before', async () => {
    montar()
    const t = await tarjeta()

    const hogar = within(t).getByRole('button', { name: /^Hogar/ })
    expect(hogar).toHaveTextContent('$40.000')
    expect(hogar).toHaveTextContent('77 %')
    expect(hogar).toHaveTextContent('↑ 100 % vs 1–28 sep')
    expect(within(t).getByRole('button', { name: /^Erney/ })).toHaveTextContent('Sin gasto en 1–28 sep')
    expect(within(t).queryByRole('button', { name: /^Mercado/ })).toBeNull()
    expect(within(t).getByRole('img', { name: 'Gasto por rubro de octubre' })).toBeInTheDocument()
    expect(within(t).getByText('2 rubros')).toBeInTheDocument()
  })

  it('the comparison explains itself with both amounts in a tooltip, on hover and on focus of the row', async () => {
    montar()
    const t = await tarjeta()
    const cambio = within(t).getByRole('button', { name: /^Hogar/ })
    const texto =
      'Del 1 al 28 de octubre llevas $40.000; en el mismo periodo de septiembre fueron $20.000: 100 % más.'

    await userEvent.hover(cambio)
    const ayuda = await screen.findByRole('tooltip')
    expect(ayuda).toHaveTextContent(texto)
    expect(cambio).toHaveAttribute('aria-describedby', ayuda.id)
    await userEvent.unhover(cambio)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())

    cambio.focus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(texto)
  })

  // The user's words: «quiero quitar este y que al darle click me filtre» the
  // «Categorías por rubro» table. The card no longer lists movements.
  it('choosing a rubro filters the Categorías por rubro table to it; tapping again clears it', async () => {
    montar()
    const t = await tarjeta()
    const tabla = await screen.findByRole('table')
    expect(within(t).queryByText('Fruver')).toBeNull()
    expect(within(t).queryByText(/movimientos/)).toBeNull()

    const erney = within(t).getByRole('button', { name: /^Erney/ })
    await userEvent.click(erney)

    expect(erney).toHaveAttribute('aria-pressed', 'true')
    expect(within(tabla).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Categoría', 'Erney', 'Total'])
    const filas = within(tabla).getAllByRole('row').slice(1)
    expect(filas).toHaveLength(1)
    expect(filas[0]).toHaveTextContent('Almuerzo')

    await userEvent.click(erney)
    expect(erney).toHaveAttribute('aria-pressed', 'false')
    expect(within(tabla).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Categoría', 'Hogar', 'Erney', 'Total'])
    expect(within(tabla).getAllByRole('row').slice(1)).toHaveLength(3)
  })

  it('Escape and the filter pill clear the chosen rubro', async () => {
    montar()
    const t = await tarjeta()
    await userEvent.click(within(t).getByRole('button', { name: /^Erney/ }))

    await userEvent.click(within(t).getByRole('button', { name: 'Quitar filtro Erney' }))
    expect(within(t).getByRole('button', { name: /^Erney/ })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(within(t).getByRole('button', { name: /^Erney/ }))
    await userEvent.keyboard('{Escape}')
    expect(within(t).getByRole('button', { name: /^Erney/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('number keys choose a rubro by its place', async () => {
    montar()
    const t = await tarjeta()
    await userEvent.keyboard('2')
    expect(within(t).getByRole('button', { name: /^Erney/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('+ Registrar gasto opens the panel searching the chosen rubro, and Deshacer deletes what was saved', async () => {
    const m = montar()
    const t = await tarjeta()
    await waitFor(() => expect(within(t).getByRole('button', { name: '+ Registrar gasto' })).toBeEnabled())
    await userEvent.click(within(t).getByRole('button', { name: /^Hogar/ }))

    await userEvent.click(within(t).getByRole('button', { name: '+ Gasto en Hogar' }))
    const panel = screen.getByRole('dialog')
    const selector = within(panel).getByRole('region', { name: 'Todas las categorías' })
    expect(within(selector).getByRole('searchbox', { name: 'Buscar categoría' })).toHaveValue('Hogar')
    expect(within(selector).getByRole('button', { name: /^Bus.*Hogar › Transporte/ })).toBeInTheDocument()
    await userEvent.click(within(selector).getByRole('button', { name: /^Taxi.*Hogar › Transporte/ }))
    await userEvent.type(within(panel).getByLabelText('Valor'), '8000')
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar gasto/ }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const registro = vi.mocked(m.ejecutar).mock.calls.find(([f]) => f === 'registrar_movimiento')!
    expect(registro[1]).toMatchObject({ p_category_id: 'taxi', p_amount: 8000 })
    const aviso = await screen.findByRole('status', { name: 'Movimiento guardado' })

    await userEvent.click(within(aviso).getByRole('button', { name: 'Deshacer' }))
    expect(m.ejecutar).toHaveBeenLastCalledWith('borrar_movimiento', { p_id: registro[1].p_id })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Movimiento guardado' })).toBeNull())
  })

  it('a rubro with a single subcategory comes already chosen', async () => {
    montar()
    const t = await tarjeta()
    await waitFor(() => expect(within(t).getByRole('button', { name: '+ Registrar gasto' })).toBeEnabled())
    await userEvent.click(within(t).getByRole('button', { name: /^Erney/ }))
    await userEvent.click(within(t).getByRole('button', { name: '+ Gasto en Erney' }))

    const panel = screen.getByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Casino, de Erney' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel).getByText('Almuerzo › Casino')).toBeInTheDocument()
    expect(within(panel).queryByRole('region', { name: 'Todas las categorías' })).toBeNull()
  })
})

describe('budgets per rubro', () => {
  const sept = (rubroId: string, monto: number): FilaDePresupuesto => ({ id: `b-${rubroId}`, rubroId, periodo: '2026-09-01', monto, borrado: false })

  it('a budget set in the card shows what is left, or how much it went over, and goes to the database for this month on', async () => {
    const t = tablero()
    montar(undefined, t)
    const c = await tarjeta()
    await userEvent.click(within(c).getByRole('button', { name: 'Presupuestos' }))
    const form = within(c).getByRole('form', { name: 'Presupuestos por rubro' })
    expect(form).toHaveTextContent('desde octubre en adelante')
    await userEvent.type(within(form).getByLabelText('Hogar'), '50.000')
    await userEvent.type(within(form).getByLabelText('Erney'), '10.000')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar presupuestos' }))

    await waitFor(() => expect(within(c).queryByRole('form', { name: 'Presupuestos por rubro' })).toBeNull())
    expect(t.fijarPresupuestos).toHaveBeenCalledWith('2026-10', { hogar: 50000, erney: 10000 })
    expect(await within(c).findByText('Quedan $10.000 de $50.000')).toBeInTheDocument()
    expect(within(c).getByRole('button', { name: /^Erney/ })).toHaveTextContent('Te pasaste $2.000 de $10.000')
    expect(t.filas).toEqual([
      expect.objectContaining({ rubroId: 'hogar', periodo: '2026-10-01', monto: 50000, borrado: false }),
      expect.objectContaining({ rubroId: 'erney', periodo: '2026-10-01', monto: 10000, borrado: false }),
    ])
  })

  it('a budget from an earlier month carries forward; emptying it leaves that month alone; a wrong one says so', async () => {
    const t = tablero([sept('hogar', 50000)])
    montar(undefined, t)
    const c = await tarjeta()
    expect(await within(c).findByText('Quedan $10.000 de $50.000')).toBeInTheDocument()
    await userEvent.click(within(c).getByRole('button', { name: 'Presupuestos' }))
    const form = within(c).getByRole('form', { name: 'Presupuestos por rubro' })
    expect(within(form).getByLabelText('Hogar')).toHaveValue('50.000')
    await userEvent.type(within(form).getByLabelText('Erney'), 'mucho')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar presupuestos' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('El presupuesto de Erney tiene que ser un número')

    await userEvent.clear(within(form).getByLabelText('Erney'))
    await userEvent.clear(within(form).getByLabelText('Hogar'))
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar presupuestos' }))
    await waitFor(() => expect(within(c).getByRole('button', { name: /^Hogar/ })).not.toHaveTextContent('Quedan'))
    expect(t.fijarPresupuestos).toHaveBeenCalledWith('2026-10', { hogar: null })
    // September keeps its budget; October gets a removed row that stops it.
    expect(t.filas).toEqual([
      sept('hogar', 50000),
      expect.objectContaining({ rubroId: 'hogar', periodo: '2026-10-01', monto: 50000, borrado: true }),
    ])
  })

  it('when saving fails, the form stays and says why', async () => {
    const t = tablero()
    t.fijarPresupuestos.mockRejectedValueOnce(new Error('sin red'))
    montar(undefined, t)
    const c = await tarjeta()
    await userEvent.click(within(c).getByRole('button', { name: 'Presupuestos' }))
    const form = within(c).getByRole('form', { name: 'Presupuestos por rubro' })
    await userEvent.type(within(form).getByLabelText('Hogar'), '50.000')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar presupuestos' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('No se pudieron guardar los presupuestos. sin red')
    expect(within(form).getByRole('button', { name: 'Guardar presupuestos' })).toBeEnabled()
  })

  it('budgets kept in this browser before go to the database once, then are forgotten here', async () => {
    localStorage.setItem('presupuestos-por-rubro', JSON.stringify({ hogar: 50000, otro: 1000, erney: 99 }))
    const t = tablero([sept('erney', 10000)])
    montar(undefined, t)
    const c = await tarjeta()
    // Erney already had one in the database, and «otro» is not a rubro of this household.
    await waitFor(() => expect(t.fijarPresupuestos).toHaveBeenCalledWith('2026-10', { hogar: 50000 }))
    expect(await within(c).findByText('Quedan $10.000 de $50.000')).toBeInTheDocument()
    await waitFor(() => expect(localStorage.getItem('presupuestos-por-rubro')).toBeNull())
    expect(t.fijarPresupuestos).toHaveBeenCalledTimes(1)
  })

  it('without a way to save them, budgets show but cannot be edited', async () => {
    const t = tablero([sept('hogar', 50000)])
    montar(undefined, { cargar: t.cargar })
    const c = await tarjeta()
    expect(await within(c).findByText('Quedan $10.000 de $50.000')).toBeInTheDocument()
    expect(within(c).queryByRole('button', { name: 'Presupuestos' })).toBeNull()
  })
})
