import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProveedorDeSesion, type ClienteDeAuth } from '../auth/sesion'
import { idDelRubroDeAjuste } from '../tablero/calculo'
import { Tablero } from '../tablero/Tablero'
import type { FuenteDelTablero } from '../tablero/fuente'
import type { FuenteDeFacturas } from '../facturas/fuente'
import type { FuenteDeMovimientos } from './fuente'
import { ErrorDelServidor, MENSAJE_GENERICO, traducirError, type DatosDeMovimientos } from './reglas'

const auth: ClienteDeAuth = {
  getSession: async () => ({ data: { session: { user: { email: 'erney@example.com' } } } }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  signInWithPassword: async () => ({ error: null }),
  signInWithOAuth: async () => ({ error: null }),
  signOut: async () => ({ error: null }),
}

const tablero = (): FuenteDelTablero => ({
  cargar: vi.fn(async () => ({ hogarId: 'h1', datos: { movimientos: [], partes: [], categorias: [] } })),
})

const datos: DatosDeMovimientos = {
  hogarId: 'h1',
  cuentas: [
    { id: 'efe', nombre: 'Efectivo', tipo: 'cash', viva: true },
    { id: 'nequi', nombre: 'Nequi', tipo: 'wallet', viva: true },
    { id: 'tc', nombre: 'Master Card BBVA', tipo: 'credit_card', viva: true, foto: 'https://fotos.test/tc.png' },
    { id: 'aho', nombre: 'Ahorros', tipo: 'savings', viva: true },
  ],
  categorias: [
    { id: 'hogar', nombre: 'Hogar', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'musgo', viva: true },
    { id: 'mercado', nombre: 'Mercado', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
    { id: 'frutas', nombre: 'Frutas y verduras', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: true },
    { id: 'aseo', nombre: 'Aseo', tipo: 'expense', nivel: 'subcategory', padreId: 'mercado', color: null, viva: true },
    { id: 'ing', nombre: 'Ingresos', tipo: 'income', nivel: 'rubro', padreId: null, color: 'marino', viva: true },
    { id: 'sueldo', nombre: 'Sueldo', tipo: 'income', nivel: 'subcategory', padreId: 'ing', color: null, viva: true },
  ],
  movimientos: [
    { id: 'm1', tipo: 'expense', monto: 5000, fecha: '2026-10-24T20:00:00Z', cuentaId: 'tc', categoriaId: 'frutas', rubroId: 'hogar', comercio: 'Aguacate', nota: null },
    { id: 'm2', tipo: 'expense', monto: 2600, fecha: '2026-10-27T13:00:00Z', cuentaId: 'efe', categoriaId: 'aseo', rubroId: 'hogar', comercio: null, nota: null },
    { id: 'm3', tipo: 'income', monto: 100000, fecha: '2026-10-01T15:00:00Z', cuentaId: 'aho', categoriaId: 'sueldo', rubroId: 'ing', comercio: 'Empresa', nota: null },
  ],
}

function movimientos(
  ejecutar: FuenteDeMovimientos['ejecutar'] = vi.fn(async () => {}),
  cargados: DatosDeMovimientos = datos,
): FuenteDeMovimientos {
  return {
    cargar: vi.fn(async () => cargados),
    saldo: vi.fn(async (id: string) => ({ efe: 80000, tc: -150000, nequi: 30000, aho: 900000 })[id] ?? null),
    ejecutar: vi.fn(ejecutar),
  }
}

// 20:30 UTC on Oct 28 is 15:30 in Bogotá.
const ahora = () => new Date('2026-10-28T20:30:00Z')

function montar(m: FuenteDeMovimientos, t: FuenteDelTablero = tablero(), pestana: string | null = 'movimientos') {
  // The web remembers the last tab; these tests start on the movements.
  if (pestana) window.localStorage.setItem('pestana-del-tablero', pestana)
  else window.localStorage.removeItem('pestana-del-tablero')
  render(
    <ProveedorDeSesion cliente={auth}>
      <Tablero fuente={t} movimientos={m} mesInicial="2026-10" ahora={ahora} />
    </ProveedorDeSesion>,
  )
  return t
}

const panel = () => screen.getByRole('dialog')
const guardar = (p: HTMLElement) => within(p).getByRole('button', { name: /^Guardar (gasto|ingreso)/ })

/** Date, merchant, notes and receipt are folded under «Más detalles». */
async function abrirDetalles(p: HTMLElement) {
  const boton = within(p).getByRole('button', { name: /^Más detalles/ })
  if (boton.getAttribute('aria-expanded') === 'false') await userEvent.click(boton)
}

async function registrarGasto() {
  await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
  const p = panel()
  await userEvent.type(within(p).getByLabelText('Valor'), '12.000')
  await userEvent.click(within(p).getByRole('button', { name: 'Más' }))
  await userEvent.type(within(p).getByRole('searchbox', { name: 'Buscar categoría' }), 'fruta')
  await userEvent.click(within(p).getByRole('button', { name: /^Frutas y verduras.*Hogar › Mercado/ }))
  await abrirDetalles(p)
  await userEvent.type(within(p).getByLabelText('Comercio'), 'Fruver')
  return p
}

describe('the movements of the month', () => {
  const abrirLista = async () => {
    montar(movimientos())
    return screen.findByRole('region', { name: 'Movimientos de octubre' })
  }
  const filasDe = (lista: HTMLElement) => within(lista).getAllByRole('listitem')

  it('groups the movements by day, newest first, with each day subtotal', async () => {
    const lista = await abrirLista()

    const dias = await within(lista).findAllByRole('heading', { level: 3 })
    expect(dias.map((d) => d.textContent)).toEqual([
      'Martes 27 oct−$2.600',
      'Sábado 24 oct−$5.000',
      'Jueves 1 oct+$100.000',
    ])
  })

  it('shows merchant (or category), path without the person, person, account and signed amount', async () => {
    const lista = await abrirLista()

    const filas = filasDe(lista)
    expect(filas).toHaveLength(3)
    expect(filas[0]).toHaveTextContent('Aseo')
    expect(filas[0]).toHaveTextContent('Efectivo')
    expect(filas[1]).toHaveTextContent('Aguacate')
    expect(filas[1]).toHaveTextContent('Mercado › Frutas y verduras · Hogar · Master Card BBVA')
    expect(filas[1]).toHaveTextContent('−$5.000')
    expect(filas[2]).toHaveTextContent('+$100.000')
  })

  it('orders by date, newest first or oldest first', async () => {
    const lista = await abrirLista()
    const orden = within(lista).getByRole('button', { name: 'Más recientes primero' })

    await userEvent.click(orden)

    const dias = within(lista).getAllByRole('heading', { level: 3 })
    expect(dias.map((d) => d.textContent?.split(/[−+]/)[0])).toEqual(['Jueves 1 oct', 'Sábado 24 oct', 'Martes 27 oct'])
    expect(within(lista).getByRole('button', { name: 'Más antiguos primero' })).toBeInTheDocument()

    await userEvent.click(within(lista).getByRole('button', { name: 'Más antiguos primero' }))
    expect(within(lista).getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Martes 27 oct')
  })

  it('sums what it shows', async () => {
    const lista = await abrirLista()

    expect(within(lista).getByText('3 movimientos')).toBeInTheDocument()
    expect(within(lista).getByText('−$7.600')).toBeInTheDocument()
    expect(within(lista).getByText('+$100.000', { selector: '.resumen b' })).toBeInTheDocument()
  })

  it('filters by kind', async () => {
    const lista = await abrirLista()

    await userEvent.click(within(lista).getByRole('button', { name: 'Gastos' }))

    expect(within(lista).getByRole('button', { name: 'Gastos' })).toHaveAttribute('aria-pressed', 'true')
    expect(filasDe(lista)).toHaveLength(2)
    expect(within(lista).getByText('2 movimientos')).toBeInTheDocument()

    await userEvent.click(within(lista).getByRole('button', { name: 'Ingresos' }))
    expect(filasDe(lista)).toHaveLength(1)
  })

  it('searches merchant, category and account, without caring for accents or case', async () => {
    const lista = await abrirLista()
    const buscar = within(lista).getByRole('searchbox', { name: 'Buscar movimientos' })

    await userEvent.type(buscar, 'MASTER')
    expect(filasDe(lista)).toHaveLength(1)
    expect(filasDe(lista)[0]).toHaveTextContent('Aguacate')

    await userEvent.clear(buscar)
    await userEvent.type(buscar, 'mercado')
    expect(filasDe(lista)).toHaveLength(2)

    await userEvent.clear(buscar)
    await userEvent.type(buscar, 'sueldó')
    expect(filasDe(lista)).toHaveLength(1)

    await userEvent.clear(buscar)
    await userEvent.type(buscar, 'zzz')
    expect(within(lista).queryAllByRole('listitem')).toHaveLength(0)
    expect(within(lista).getByText('Ningún movimiento coincide.')).toBeInTheDocument()
  })

  it('shows the merchant as the title and the note below, so the list reads at a glance', async () => {
    const m = movimientos()
    m.cargar = vi.fn(async (): Promise<DatosDeMovimientos> => ({
      ...datos,
      categorias: [
        ...datos.categorias,
        { id: 'alm', nombre: 'Almuerzos', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
        { id: 'alm-g', nombre: 'General', tipo: 'expense', nivel: 'subcategory', padreId: 'alm', color: null, viva: true },
      ],
      movimientos: [
        { id: 'n1', tipo: 'expense', monto: 12580, fecha: '2026-10-20T15:00:00Z', cuentaId: 'efe', categoriaId: 'aseo', rubroId: 'hogar', comercio: 'Uber', nota: 'Charquito - Apartamento' },
        { id: 'n2', tipo: 'expense', monto: 23000, fecha: '2026-10-19T15:00:00Z', cuentaId: 'efe', categoriaId: 'alm-g', rubroId: 'hogar', comercio: null, nota: null },
        { id: 'n3', tipo: 'expense', monto: 8000, fecha: '2026-10-18T15:00:00Z', cuentaId: 'efe', categoriaId: 'aseo', rubroId: 'hogar', comercio: null, nota: 'Jabón' },
      ],
    }))
    montar(m)

    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    const [conNota, sinNada, soloNota] = await within(lista).findAllByRole('listitem')
    expect(conNota.querySelector('.fila-titulo')).toHaveTextContent(/^Uber$/)
    expect(conNota.querySelector('.fila-detalle')).toHaveTextContent(/^Charquito - Apartamento · Mercado › Aseo · Hogar · Efectivo$/)
    // Without a merchant the note is the title.
    expect(soloNota.querySelector('.fila-titulo')).toHaveTextContent(/^Jabón$/)
    expect(soloNota.querySelector('.fila-detalle')).toHaveTextContent(/^Mercado › Aseo · Hogar · Efectivo$/)
    // Without merchant or note the title is the category, never the «General» filler.
    expect(sinNada.querySelector('.fila-titulo')).toHaveTextContent(/^Almuerzos$/)
    expect(sinNada.querySelector('.fila-detalle')).toHaveTextContent(/^Hogar · Efectivo$/)
  })

  it('does not repeat the merchant or a repeated level in the path', async () => {
    const m = movimientos()
    m.cargar = vi.fn(async (): Promise<DatosDeMovimientos> => ({
      ...datos,
      categorias: [
        ...datos.categorias,
        { id: 'aj', nombre: 'Ajuste de saldo', tipo: 'income', nivel: 'rubro', padreId: null, color: null, viva: true },
        { id: 'aj-c', nombre: 'Corrección', tipo: 'income', nivel: 'category', padreId: 'aj', color: null, viva: true },
        { id: 'aj-s', nombre: 'Corrección', tipo: 'income', nivel: 'subcategory', padreId: 'aj-c', color: null, viva: true },
      ],
      movimientos: [
        { id: 'a1', tipo: 'income', monto: 59800, fecha: '2026-10-20T15:00:00Z', cuentaId: 'efe', categoriaId: 'aj-s', rubroId: 'aj', comercio: 'Corrección', nota: null },
      ],
    }))
    montar(m)

    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    const [fila] = await within(lista).findAllByRole('listitem')
    expect(fila.querySelector('.fila-detalle')).toHaveTextContent(/^Ajuste de saldo · Efectivo$/)
  })

  it("shows the rubro's photo at the start of each row, and its initials when it has none", async () => {
    const m = movimientos()
    m.cargar = vi.fn(async (): Promise<DatosDeMovimientos> => ({
      ...datos,
      categorias: datos.categorias.map((c) => (c.id === 'hogar' ? { ...c, foto: 'https://fotos.test/hogar.png' } : c)),
    }))
    montar(m)

    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    const [aseo, , sueldo] = await within(lista).findAllByRole('listitem')
    expect(aseo.querySelector('.cara-de-rubro')).toHaveAttribute('src', 'https://fotos.test/hogar.png')
    expect(sueldo.querySelector('.cara-de-rubro')).toHaveTextContent(/^I$/)
  })

  it('shows the account photo when it has one, and its initials when not', async () => {
    const lista = await abrirLista()

    const filas = filasDe(lista)
    expect(filas[1].querySelector('img.cara')).toHaveAttribute('src', 'https://fotos.test/tc.png')
    expect(filas[0].querySelector('img.cara')).toBeNull()
    expect(filas[0].querySelector('.cara')).toHaveTextContent('E')
  })
})

describe('searching every month', () => {
  const viejo = { id: 'v1', tipo: 'expense' as const, monto: 7000, fecha: '2025-08-12T15:00:00Z', cuentaId: 'tc', categoriaId: 'frutas', rubroId: 'hogar', comercio: 'Aguacate Hass', nota: null }

  it('on request, asks the server and lists the other months, the one on screen left out', async () => {
    const m = movimientos()
    m.buscar = vi.fn(async () => [datos.movimientos[0], viejo])
    montar(m)
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' }), 'aguacate')
    expect(m.buscar).not.toHaveBeenCalled()

    await userEvent.click(within(lista).getByRole('button', { name: 'Buscar «aguacate» en todos los meses' }))

    expect(m.buscar).toHaveBeenCalledWith({ texto: 'aguacate', cuentaIds: [], categoriaIds: [] })
    const otros = await within(lista).findByRole('region', { name: 'En otros meses' })
    expect(within(otros).getAllByRole('listitem')).toHaveLength(1)
    expect(within(otros).getByRole('button', { name: /Aguacate Hass.*12 ago 2025 · Master Card BBVA/ })).toBeInTheDocument()

    await userEvent.click(within(otros).getByRole('button', { name: /Aguacate Hass/ }))
    expect(within(panel()).getByLabelText('Valor')).toHaveValue('7.000')
  })

  it('sends the ids of the accounts and categories whose name holds the text, accents aside', async () => {
    const m = movimientos()
    m.buscar = vi.fn(async () => [])
    montar(m)
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' }), 'nequí')
    await userEvent.click(within(lista).getByRole('button', { name: /en todos los meses/ }))
    expect(m.buscar).toHaveBeenCalledWith({ texto: 'nequí', cuentaIds: ['nequi'], categoriaIds: [] })
    expect(await within(lista).findByText('Nada más con «nequí».')).toBeInTheDocument()
  })

  it('a full page offers older ones, asked from where it ended; it sums what came', async () => {
    const fila = (i: number) => ({ ...viejo, id: `v${i}`, fecha: `2025-0${1 + (i % 8)}-12T15:00:00Z`, monto: 1000 })
    const primera = Array.from({ length: 60 }, (_, i) => fila(i))
    const m = movimientos()
    m.buscar = vi.fn(async (_q, desde = 0) => (desde === 0 ? primera : [fila(60), fila(61)]))
    montar(m)
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' }), 'aguacate')
    await userEvent.click(within(lista).getByRole('button', { name: /en todos los meses/ }))
    const otros = await within(lista).findByRole('region', { name: 'En otros meses' })
    expect(otros).toHaveTextContent('60 movimientos · gastos $60.000 · hay más, más antiguos')

    await userEvent.click(within(otros).getByRole('button', { name: 'Ver más antiguos' }))
    expect(m.buscar).toHaveBeenLastCalledWith({ texto: 'aguacate', cuentaIds: [], categoriaIds: [] }, 60)
    await waitFor(() => expect(within(otros).getAllByRole('listitem')).toHaveLength(62))
    expect(otros).toHaveTextContent('62 movimientos · gastos $62.000')
    expect(within(otros).queryByRole('button', { name: 'Ver más antiguos' })).toBeNull()
  })

  it('without a server search there is no button', async () => {
    montar(movimientos())
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' }), 'aguacate')
    expect(within(lista).queryByRole('button', { name: /en todos los meses/ })).toBeNull()
  })
})

describe('the Resumen and Movimientos tabs', () => {
  it('opens on Resumen the first time; Movimientos shows the list instead', async () => {
    montar(movimientos(), tablero(), null)

    const resumen = await screen.findByRole('tab', { name: 'Resumen' })
    expect(resumen).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('region', { name: 'Gastado en octubre' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Movimientos de octubre' })).toBeNull()

    await userEvent.click(screen.getByRole('tab', { name: 'Movimientos' }))

    expect(await screen.findByRole('region', { name: 'Movimientos de octubre' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Gastado en octubre' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Movimientos' })).toHaveAttribute('aria-selected', 'true')
  })

  it('remembers the last tab for the next visit', async () => {
    montar(movimientos(), tablero(), null)
    await userEvent.click(await screen.findByRole('tab', { name: 'Movimientos' }))

    expect(window.localStorage.getItem('pestana-del-tablero')).toBe('movimientos')
  })
})

describe('the filter panel', () => {
  // Two rubros, two categories under Hogar, and four days of October.
  const conRubros: DatosDeMovimientos = {
    ...datos,
    categorias: [
      ...datos.categorias,
      { id: 'servicios', nombre: 'Servicios', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true },
      { id: 'luz', nombre: 'Luz', tipo: 'expense', nivel: 'subcategory', padreId: 'servicios', color: null, viva: true },
      { id: 'erney', nombre: 'Erney', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'cielo', viva: true },
      { id: 'comida', nombre: 'Comida', tipo: 'expense', nivel: 'category', padreId: 'erney', color: null, viva: true },
      { id: 'almuerzo', nombre: 'Almuerzo', tipo: 'expense', nivel: 'subcategory', padreId: 'comida', color: null, viva: true },
    ],
    movimientos: [
      ...datos.movimientos,
      { id: 'm4', tipo: 'expense', monto: 142300, fecha: '2026-10-14T15:00:00Z', cuentaId: 'efe', categoriaId: 'luz', rubroId: 'hogar', comercio: 'Factura de luz', nota: null },
      { id: 'm5', tipo: 'expense', monto: 87400, fecha: '2026-10-17T18:00:00Z', cuentaId: 'tc', categoriaId: 'almuerzo', rubroId: 'erney', comercio: 'Frisby', nota: null },
    ],
  }
  const abrir = async () => {
    montar(movimientos(undefined, conRubros))
    return screen.findByRole('region', { name: 'Movimientos de octubre' })
  }
  /** Rubros start folded: their categories show after the arrow. */
  const desplegar = (lista: HTMLElement, rubro: string) =>
    userEvent.click(within(lista).getByRole('button', { name: `Ver categorías de ${rubro}` }))
  const comercios = (lista: HTMLElement) =>
    within(lista)
      .getAllByRole('listitem')
      .map((f) => f.querySelector('.fila-titulo')?.textContent)

  it('lists each expense rubro with its categories and what each one spent', async () => {
    const lista = await abrir()

    const panel = within(lista).getByRole('group', { name: 'Rubros y categorías' })
    expect(within(panel).getByRole('checkbox', { name: 'Hogar' })).not.toBeChecked()
    expect(within(panel).getByText('$149.900')).toBeInTheDocument()
    // Folded until asked, so the panel stays short.
    expect(within(panel).queryByRole('checkbox', { name: 'Servicios' })).toBeNull()
    const flecha = within(panel).getByRole('button', { name: 'Ver categorías de Hogar' })
    expect(flecha).toHaveAttribute('aria-expanded', 'false')

    await desplegar(lista, 'Hogar')

    expect(flecha).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel).getByRole('checkbox', { name: 'Servicios' })).toBeInTheDocument()
    await desplegar(lista, 'Hogar')
    expect(within(panel).queryByRole('checkbox', { name: 'Servicios' })).toBeNull()
    expect(within(panel).getByRole('checkbox', { name: 'Erney' })).toBeInTheDocument()
    expect(within(panel).queryByRole('checkbox', { name: 'Ingresos' })).toBeNull()
  })

  it('a rubro shows only its movements; a category, only the ones under it', async () => {
    const lista = await abrir()

    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Erney' }))
    expect(comercios(lista)).toEqual(['Frisby'])

    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Erney' }))
    await desplegar(lista, 'Hogar')
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Servicios' }))
    expect(comercios(lista)).toEqual(['Factura de luz'])
    expect(within(lista).getByText('1 movimiento')).toBeInTheDocument()
  })

  it('unchecking one category of a checked rubro keeps the rest of the rubro', async () => {
    const lista = await abrir()

    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Hogar' }))
    await desplegar(lista, 'Hogar')
    expect(within(lista).getByRole('checkbox', { name: 'Servicios' })).toBeChecked()
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Servicios' }))

    expect(comercios(lista)).toEqual(['Aseo', 'Aguacate'])
    expect(within(lista).getByRole('checkbox', { name: 'Hogar' })).toHaveAttribute('aria-checked', 'mixed')
  })

  it('the search box narrows the rubros and opens the ones whose categories match', async () => {
    const lista = await abrir()
    const panel = within(lista).getByRole('group', { name: 'Rubros y categorías' })

    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar rubro o categoría' }), 'servi')

    expect(within(panel).getByRole('checkbox', { name: 'Servicios' })).toBeInTheDocument()
    expect(within(panel).getByRole('checkbox', { name: 'Hogar' })).toBeInTheDocument()
    expect(within(panel).queryByRole('checkbox', { name: 'Erney' })).toBeNull()
    // The search only narrows the panel, never the movements.
    expect(comercios(lista)).toHaveLength(conRubros.movimientos.length)
  })

  it('says so when no rubro or category matches, and Escape clears the search', async () => {
    const lista = await abrir()
    const buscar = within(lista).getByRole('searchbox', { name: 'Buscar rubro o categoría' })

    await userEvent.type(buscar, 'xyz')
    expect(within(lista).getByText('Sin resultados para «xyz»')).toBeInTheDocument()

    await userEvent.type(buscar, '{Escape}')
    expect(buscar).toHaveValue('')
    expect(within(lista).getByRole('checkbox', { name: 'Erney' })).toBeInTheDocument()
    expect(within(lista).queryByRole('checkbox', { name: 'Servicios' })).toBeNull()
  })

  it('a checked category hidden by the search stays checked', async () => {
    const lista = await abrir()
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Erney' }))

    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar rubro o categoría' }), 'servi')

    expect(comercios(lista)).toEqual(['Frisby'])
  })

  it('marks Colombian holidays on the calendar, with their name', async () => {
    const lista = await abrir()

    const festivo = within(lista).getByRole('button', { name: '12 de octubre, festivo: Día de la Raza' })
    expect(festivo).toHaveClass('festivo')
    expect(festivo).not.toHaveAttribute('title')
    await userEvent.hover(festivo)
    const ayuda = await screen.findByRole('tooltip')
    expect(ayuda.textContent).toMatch(/^Día de la Raza( · \$[\d.]+)?$/)
    expect(festivo).toHaveAttribute('aria-describedby', ayuda.id)
    expect(within(lista).getByRole('button', { name: '13 de octubre' })).not.toHaveClass('festivo')
  })

  it('two taps on the calendar choose the days between them', async () => {
    const lista = await abrir()

    await userEvent.click(within(lista).getByRole('button', { name: '24 de octubre' }))
    expect(comercios(lista)).toEqual(['Aguacate'])

    await userEvent.click(within(lista).getByRole('button', { name: '14 de octubre' }))
    expect(comercios(lista)).toEqual(['Aguacate', 'Frisby', 'Factura de luz'])
    expect(within(lista).getByRole('button', { name: '17 de octubre' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('after the first day, hovering another one previews the range', async () => {
    const lista = await abrir()
    const dia = (n: number) => within(lista).getByRole('button', { name: `${n} de octubre` })

    await userEvent.click(dia(14))
    await userEvent.hover(dia(17))

    expect([13, 14, 15, 16, 17, 18].map((n) => dia(n).dataset.previa === 'true')).toEqual([
      false, false, true, true, true, false,
    ])

    await userEvent.unhover(within(lista).getByRole('group', { name: 'Días del mes' }))
    expect(dia(16).dataset.previa).toBeUndefined()
  })

  it('keeps the filters after saving a movement', async () => {
    const m = movimientos(undefined, conRubros)
    // The reload after saving takes a while, as over the network.
    let soltar: () => void = () => {}
    const t = tablero()
    const rapida = t.cargar
    t.cargar = vi.fn<FuenteDelTablero['cargar']>(async (mes) => {
      if (vi.mocked(t.cargar).mock.calls.length > 1) await new Promise<void>((ok) => (soltar = ok))
      return rapida(mes)
    })
    montar(m, t)
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Erney' }))
    await userEvent.click(within(lista).getByRole('button', { name: '14 de octubre' }))
    await userEvent.click(within(lista).getByRole('button', { name: '20 de octubre' }))

    const p = await registrarGasto()
    await userEvent.click(guardar(p))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // The month loaded again after the save; while it loads, the list stays.
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('region', { name: 'Movimientos de octubre' })).toBeInTheDocument()
    soltar()

    const despues = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    expect(within(despues).getByRole('checkbox', { name: 'Erney' })).toBeChecked()
    const activos = within(despues).getByRole('group', { name: 'Filtros activos' })
    expect(within(activos).getByRole('button', { name: 'Quitar 14 al 20 oct' })).toBeInTheDocument()
    expect(within(activos).getByRole('button', { name: 'Quitar Erney' })).toBeInTheDocument()
    expect(comercios(despues)).toEqual(['Frisby'])
  })

  it('on a phone the filters start folded behind a button that counts the active ones', async () => {
    const lista = await abrir()
    const boton = within(lista).getByRole('button', { name: 'Filtrar por día y rubro' })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(lista.querySelector('.lista-con-filtros')).not.toHaveClass('filtros-abiertos')

    await userEvent.click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    expect(lista.querySelector('.lista-con-filtros')).toHaveClass('filtros-abiertos')

    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Hogar' }))
    expect(within(lista).getByRole('button', { name: 'Filtrar por día y rubro, 1 activos' })).toHaveTextContent('Filtros1')
  })

  it('shows each active filter as a chip above the list, and Limpiar todo clears them all', async () => {
    const lista = await abrir()

    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Hogar' }))
    await userEvent.click(within(lista).getByRole('button', { name: '14 de octubre' }))
    await userEvent.click(within(lista).getByRole('button', { name: '27 de octubre' }))
    const activos = within(lista).getByRole('group', { name: 'Filtros activos' })
    expect(within(activos).getByRole('button', { name: 'Quitar 14 al 27 oct' })).toBeInTheDocument()
    expect(within(activos).getByRole('button', { name: 'Quitar Hogar' })).toBeInTheDocument()

    await userEvent.click(within(activos).getByRole('button', { name: 'Limpiar todo' }))

    expect(within(lista).getAllByRole('listitem')).toHaveLength(5)
    expect(within(lista).queryByRole('group', { name: 'Filtros activos' })).toBeNull()
  })

  it('a chip ✕ removes only its filter; a category chip reads Rubro › Categoría', async () => {
    const lista = await abrir()
    await desplegar(lista, 'Hogar')
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Servicios' }))
    await userEvent.click(within(lista).getByRole('button', { name: '14 de octubre' }))
    const activos = within(lista).getByRole('group', { name: 'Filtros activos' })

    await userEvent.click(within(activos).getByRole('button', { name: 'Quitar 14 oct' }))

    expect(within(activos).queryByRole('button', { name: 'Quitar 14 oct' })).toBeNull()
    expect(within(activos).getByRole('button', { name: 'Quitar Hogar › Servicios' })).toBeInTheDocument()
    expect(comercios(lista)).toEqual(['Factura de luz'])
  })

  it('a partly checked rubro says how many of its categories are checked', async () => {
    const lista = await abrir()
    await desplegar(lista, 'Hogar')
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Servicios' }))

    expect(within(lista).getByRole('checkbox', { name: 'Hogar' })).toHaveAttribute('aria-checked', 'mixed')
    expect(within(lista).getByText('1 de 2')).toBeInTheDocument()
  })

  it('while searching, says the search does not change what is checked', async () => {
    const lista = await abrir()
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Erney' }))
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar rubro o categoría' }), 'serv')

    expect(within(lista).getByText('Solo busca en esta lista. Lo marcado sigue igual (1 rubro).')).toBeInTheDocument()
  })

  it('spend is a bar under the day and the chosen days a ring, never the same mark', async () => {
    const lista = await abrir()
    const dia = within(lista).getByRole('button', { name: '14 de octubre' })
    expect(dia.querySelector('.gasto-del-dia')).not.toBeNull()

    await userEvent.click(dia)

    expect(dia).toHaveAttribute('aria-pressed', 'true')
    expect(dia.className).not.toMatch(/tono-/)
    expect(within(lista).getByText('gasto del día')).toBeInTheDocument()
    expect(within(lista).getByText('elegido')).toBeInTheDocument()
  })
})

describe('registering a movement', () => {
  it('folds date, merchant and notes under «Más detalles», summing up what they hold', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()
    const boton = within(p).getByRole('button', { name: /^Más detalles/ })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(boton).toHaveTextContent('Fecha, comercio, observaciones')
    expect(within(p).queryByLabelText('Comercio')).toBeNull()

    await userEvent.click(boton)
    await userEvent.type(within(p).getByLabelText('Comercio'), 'Fruver')
    await userEvent.click(within(p).getByLabelText('Fecha'))
    await userEvent.click(within(p).getByRole('button', { name: /25 de octubre de 2026/ }))
    await userEvent.click(boton)
    expect(within(p).queryByLabelText('Comercio')).toBeNull()
    expect(boton).toHaveTextContent('25 oct · Fruver')
  })

  it('saves through registrar_movimiento with every field, then closes and reloads', async () => {
    const m = movimientos()
    const t = montar(m)
    const p = await registrarGasto()
    // The date opens a calendar; picking a day closes it.
    await userEvent.click(within(p).getByLabelText('Fecha'))
    await userEvent.click(within(p).getByRole('button', { name: /25 de octubre de 2026/ }))
    expect(within(p).queryByRole('grid')).toBeNull()
    expect(within(p).getByLabelText('Fecha')).toHaveTextContent('25 oct 2026')
    await userEvent.type(within(p).getByLabelText('Observaciones'), 'Para la semana')

    await userEvent.click(guardar(p))

    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', {
      p_household_id: 'h1',
      p_account_id: 'efe',
      p_kind: 'expense',
      p_amount: 12000,
      p_category_id: 'frutas',
      p_occurred_at: '2026-10-25T15:30:00-05:00',
      p_note: 'Para la semana',
      p_merchant_name: 'Fruver',
      p_guardar_igual: false,
      p_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
    expect(t.cargar).toHaveBeenCalledTimes(2)
  })

  it('the floating button (the phone\'s «+») opens the same register panel', async () => {
    montar(movimientos())
    const flotante = await screen.findByRole('button', { name: 'Registrar movimiento' })
    await waitFor(() => expect(flotante).toBeEnabled())
    await userEvent.click(flotante)
    expect(within(panel()).getByRole('button', { name: 'Guardar gasto' })).toBeInTheDocument()
  })

  it('opens with the focus on the amount, so the value is typed at once', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    expect(within(panel()).getByLabelText('Valor')).toHaveFocus()
  })

  it('shows the amount large and grouped, and says what Guardar saves', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()
    expect(within(p).getByRole('button', { name: 'Guardar gasto' })).toBeInTheDocument()

    await userEvent.type(within(p).getByLabelText('Valor'), '14500')

    expect(within(p).getByLabelText('Valor')).toHaveValue('14.500')
    expect(within(p).getByRole('button', { name: 'Guardar gasto · $14.500' })).toBeInTheDocument()
    await userEvent.click(within(p).getByRole('button', { name: 'Ingreso' }))
    expect(within(p).getByRole('button', { name: 'Guardar ingreso · $14.500' })).toBeInTheDocument()
  })

  it('offers the accounts that accept the kind, the most used first, with its balance', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()

    const sale = within(p).getByRole('group', { name: 'Sale de' })
    expect(sale).toHaveTextContent('Efectivo')
    expect(await within(sale).findByText('saldo $80.000')).toBeInTheDocument()
    expect(within(sale).getByRole('button', { name: 'Master Card BBVA' })).toBeInTheDocument()
    expect(within(sale).queryByRole('button', { name: 'Ahorros' })).not.toBeInTheDocument()
    await userEvent.click(within(sale).getByRole('button', { name: 'Otra…' }))
    // A searchable list with each account's photo or initials, as in Transferir.
    const otras = within(sale).getByRole('listbox', { name: 'Otra cuenta' })
    expect(within(sale).getByRole('combobox', { name: 'Buscar cuenta' })).toHaveFocus()
    expect(within(otras).queryByRole('option', { name: /^Ahorros/ })).not.toBeInTheDocument()
    const nequi = within(otras).getByRole('option', { name: /^Nequi/ })
    expect(nequi.querySelector('.cara')).not.toBeNull()
    await userEvent.type(within(sale).getByRole('combobox', { name: 'Buscar cuenta' }), 'neq')
    await userEvent.click(within(sale).getByRole('option', { name: /^Nequi/ }))
    expect(within(sale).queryByRole('listbox')).not.toBeInTheDocument()
    expect(within(sale).getByText('Nequi', { selector: '.cuenta-elegida b' })).toBeInTheDocument()

    await userEvent.click(within(p).getByRole('button', { name: 'Ingreso' }))
    const entra = within(p).getByRole('group', { name: 'Entra a' })
    expect(entra).toHaveTextContent('Ahorros')
    expect(within(entra).queryByRole('button', { name: 'Master Card BBVA' })).not.toBeInTheDocument()
  })

  it('shows a rule of the server inside the panel and keeps it open', async () => {
    const m = movimientos(async () => {
      throw new ErrorDelServidor('No te alcanza el saldo de Efectivo.', 'saldo_insuficiente')
    })
    montar(m)
    const p = await registrarGasto()

    await userEvent.click(guardar(p))

    expect(await within(p).findByRole('alert')).toHaveTextContent('No te alcanza el saldo de Efectivo.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(m.cargar).toHaveBeenCalledTimes(1)
  })

  it('a possible duplicate can be saved anyway', async () => {
    const m = movimientos(async (_f, params) => {
      if (!params.p_guardar_igual) {
        throw new ErrorDelServidor('Ya registraste «Fruver» ese día.', 'posible_duplicado', {
          movimientoId: 'm9', fecha: '2026-10-28T13:00:00Z', comercio: 'Fruver',
        })
      }
    })
    montar(m)
    const p = await registrarGasto()
    await userEvent.click(guardar(p))
    expect(await within(p).findByRole('alert')).toHaveTextContent('Ya registraste «Fruver» ese día.')

    await userEvent.click(within(p).getByRole('button', { name: 'Guardar igual' }))

    expect(m.ejecutar).toHaveBeenLastCalledWith(
      'registrar_movimiento',
      expect.objectContaining({ p_guardar_igual: true, p_merchant_name: 'Fruver', p_amount: 12000 }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('saving again after a failure', () => {
  it('retries with the same id, so a save that did land is not doubled', async () => {
    const ejecutar = vi
      .fn<FuenteDeMovimientos['ejecutar']>()
      .mockRejectedValueOnce(new ErrorDelServidor(MENSAJE_GENERICO, null))
      .mockResolvedValueOnce(undefined)
    const m = movimientos(ejecutar)
    montar(m)
    const p = await registrarGasto()

    await userEvent.click(guardar(p))
    expect(await within(p).findByRole('alert')).toHaveTextContent(MENSAJE_GENERICO)
    await userEvent.click(guardar(p))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const ids = vi.mocked(m.ejecutar).mock.calls.map(([, params]) => params.p_id)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(ids[1])
  })

  it('takes "already exists" on a retry as saved', async () => {
    const ejecutar = vi
      .fn<FuenteDeMovimientos['ejecutar']>()
      .mockRejectedValueOnce(new ErrorDelServidor(MENSAJE_GENERICO, null))
      .mockRejectedValueOnce(new ErrorDelServidor(MENSAJE_GENERICO, 'ya_existe'))
    const m = movimientos(ejecutar)
    montar(m)
    const p = await registrarGasto()

    await userEvent.click(guardar(p))
    await within(p).findByRole('alert')
    await userEvent.click(guardar(p))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
  })
})

describe('closing the panel', () => {
  it('closes with Escape', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    expect(panel()).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not close with Escape while saving', async () => {
    let terminar: () => void = () => {}
    const m = movimientos(() => new Promise<void>((ok) => (terminar = ok)))
    montar(m)
    const p = await registrarGasto()
    await userEvent.click(guardar(p))

    await userEvent.keyboard('{Escape}')
    expect(panel()).toBeInTheDocument()

    terminar()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('signing out', () => {
  const pendiente = { id: 'p1', params: { p_amount: 1 }, resumen: 'Gasto de $1' }
  const montarConSalida = () => {
    const signOut = vi.fn(async () => ({ error: null }))
    window.localStorage.setItem('pestana-del-tablero', 'movimientos')
    render(
      <ProveedorDeSesion cliente={{ ...auth, signOut }}>
        {/* No network: what waits cannot leave on its own. */}
        <Tablero
          fuente={tablero()}
          movimientos={movimientos(async () => {
            throw new ErrorDelServidor('Sin red', 'sin_red')
          })}
          mesInicial="2026-10"
          ahora={ahora}
        />
      </ProveedorDeSesion>,
    )
    return signOut
  }

  it('leaves nothing of the money behind in this browser; the theme stays', async () => {
    localStorage.setItem('plan-de-deudas-extra', '200000')
    localStorage.setItem('tema', 'oscuro')
    sessionStorage.setItem('mes-del-tablero', '"2026-10"')
    const signOut = montarConSalida()
    await userEvent.click(await screen.findByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
    expect(localStorage.getItem('plan-de-deudas-extra')).toBeNull()
    expect(sessionStorage.getItem('mes-del-tablero')).toBeNull()
    expect(localStorage.getItem('tema')).toBe('oscuro')
    localStorage.removeItem('tema')
  })

  it('with movements not sent, asks first: Quedarme keeps them, «Salir y borrarlos» drops them', async () => {
    localStorage.setItem('movimientos-pendientes:erney@example.com', JSON.stringify([pendiente]))
    const signOut = montarConSalida()
    await userEvent.click(await screen.findByRole('button', { name: 'Salir' }))
    const pregunta = screen.getByRole('alertdialog', { name: 'Salir con movimientos sin enviar' })
    expect(pregunta).toHaveTextContent('Tienes 1 movimiento sin enviar. Si sales ahora se borran de este navegador')
    expect(signOut).not.toHaveBeenCalled()

    await userEvent.click(within(pregunta).getByRole('button', { name: 'Quedarme' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(localStorage.getItem('movimientos-pendientes:erney@example.com')).not.toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir y borrarlos' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
    expect(localStorage.getItem('movimientos-pendientes:erney@example.com')).toBeNull()
  })
})

describe('registering without network', () => {
  afterEach(() => {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith('movimientos-pendientes')) localStorage.removeItem(k)
    }
  })
  const sinRed = () => new ErrorDelServidor('No hay conexión con el servidor. Revisa tu internet.', 'sin_red')

  it('while it waits, the list shows it marked «Sin enviar», with no menu and nothing to open', async () => {
    const m = movimientos(async () => {
      throw sinRed()
    })
    montar(m)
    await userEvent.click(guardar(await registrarGasto()))
    const lista = screen.getByRole('region', { name: 'Movimientos de octubre' })
    const fila = (await within(lista).findByText('Sin enviar')).closest('li')!
    expect(fila).toHaveTextContent('−$12.000')
    expect(within(fila).queryByRole('button', { name: /Más acciones/ })).toBeNull()
    await userEvent.click(within(fila).getByRole('button'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('and the summary already counts it in its rubro', async () => {
    const m = movimientos(async () => {
      throw sinRed()
    })
    montar(m, {
      cargar: vi.fn(async () => ({
        hogarId: 'h1',
        datos: {
          movimientos: [],
          partes: [],
          categorias: [
            { id: 'hogar', nombre: 'Hogar', nivel: 'rubro', color: 'musgo' },
            { id: 'mercado', nombre: 'Mercado', nivel: 'category', color: null },
          ],
        },
      })),
    })
    await userEvent.click(guardar(await registrarGasto()))
    await userEvent.click(screen.getByRole('tab', { name: 'Resumen' }))
    const tarjeta = await screen.findByRole('region', { name: 'Por rubro' })
    expect(within(tarjeta).getByRole('button', { name: /^Hogar/ })).toHaveTextContent('$12.000')
  })

  it('keeps the movement on the device and sends it, with the same id, once the network is back', async () => {
    let conRed = false
    const m = movimientos(async () => {
      if (!conRed) throw sinRed()
    })
    montar(m)
    const p = await registrarGasto()
    await userEvent.click(guardar(p))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Movimiento guardado' })).toHaveTextContent(
      'Sin conexión: Gasto de $12.000 en Frutas y verduras quedó en este teléfono',
    )
    const espera = screen.getByRole('region', { name: 'Movimientos sin enviar' })
    expect(espera).toHaveTextContent('1 movimiento sin enviar')
    const primero = vi.mocked(m.ejecutar).mock.lastCall![1]

    conRed = true
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Movimientos sin enviar' })).toBeNull())
    expect(vi.mocked(m.ejecutar).mock.lastCall).toEqual(['registrar_movimiento', primero])
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
  })

  it('a movement the server refuses later waits for the person: Guardar igual sends it again', async () => {
    let paso = 0
    const m = movimientos(async (_f, params) => {
      paso += 1
      if (paso === 1) throw sinRed()
      if (!params.p_guardar_igual)
        throw new ErrorDelServidor('Ya registraste «Fruver» ese día.', 'posible_duplicado', { movimientoId: 'x', fecha: '', comercio: null })
    })
    montar(m)
    const p = await registrarGasto()
    await userEvent.click(guardar(p))
    await userEvent.click(screen.getByRole('button', { name: 'Enviar ahora' }))

    const espera = screen.getByRole('region', { name: 'Movimientos sin enviar' })
    expect(await within(espera).findByText('Ya registraste «Fruver» ese día.')).toBeInTheDocument()
    expect(within(espera).queryByRole('button', { name: 'Enviar ahora' })).toBeNull()

    await userEvent.click(within(espera).getByRole('button', { name: 'Guardar igual' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Movimientos sin enviar' })).toBeNull())
    expect(vi.mocked(m.ejecutar).mock.lastCall![1]).toMatchObject({ p_guardar_igual: true })
  })
})

describe('registering again what is registered often', () => {
  const uber = (id: string, dia: string) => ({
    id, tipo: 'expense' as const, monto: 12580, fecha: `2026-10-${dia}T15:00:00Z`, cuentaId: 'nequi', categoriaId: 'aseo', rubroId: 'hogar', comercio: 'Uber', nota: null,
  })
  const conHabitos: DatosDeMovimientos = { ...datos, movimientos: [...datos.movimientos, uber('u1', '02'), uber('u2', '09'), uber('u3', '16')] }

  it('Repetir fills amount, category, account and merchant in one tap', async () => {
    const m = movimientos(undefined, conHabitos)
    montar(m)
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()
    const repetir = within(p).getByRole('group', { name: 'Repetir' })
    await userEvent.click(within(repetir).getByRole('button', { name: /Uber/ }))

    expect(within(p).queryByRole('group', { name: 'Repetir' })).toBeNull()
    expect(within(p).getByLabelText('Valor')).toHaveValue('12.580')
    expect(within(p).getByRole('group', { name: 'Sale de' })).toHaveTextContent('Nequi')
    await userEvent.click(guardar(p))
    expect(m.ejecutar).toHaveBeenCalledWith(
      'registrar_movimiento',
      expect.objectContaining({ p_amount: 12580, p_category_id: 'aseo', p_account_id: 'nequi', p_merchant_name: 'Uber' }),
    )
  })

  it('with a merchant and no amount, offers the amount it always had', async () => {
    montar(movimientos(undefined, conHabitos))
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()
    await abrirDetalles(p)
    await userEvent.type(within(p).getByLabelText('Comercio'), 'uber')
    expect(within(p).getByText('Casi siempre $12.580 en uber')).toBeInTheDocument()
    await userEvent.click(within(p).getByRole('button', { name: 'Usar $12.580' }))
    expect(within(p).getByLabelText('Valor')).toHaveValue('12.580')
    expect(within(p).queryByText(/Casi siempre/)).toBeNull()
  })
})

describe('the budget, said when saving', () => {
  // Hogar already spent $7.600 in October; the test saves $12.000 more: $19.600.
  const guardarCon = async (tope: number) => {
    montar(movimientos(), {
      cargar: vi.fn(async () => ({
        hogarId: 'h1',
        datos: { movimientos: [], partes: [], categorias: [], presupuestos: { hogar: tope } },
      })),
    })
    await userEvent.click(guardar(await registrarGasto()))
    return screen.getByRole('status', { name: 'Movimiento guardado' })
  }

  it('from 80% of the rubro budget, says how much is used', async () => {
    expect(await guardarCon(20000)).toHaveTextContent('Gasto guardado: $12.000 en Frutas y verduras · llevas 98% del presupuesto de Hogar')
  })
  it('past it, says by how much', async () => {
    expect(await guardarCon(15000)).toHaveTextContent('· te pasaste $4.600 del presupuesto de Hogar')
  })
  it('far from it, says nothing more', async () => {
    expect(await guardarCon(100000)).not.toHaveTextContent('presupuesto')
  })
})

describe('not losing what was typed', () => {
  it('Escape or ✕ with a value written ask first; Seguir editando keeps it all', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    await userEvent.keyboard('{Escape}')
    const pregunta = within(p).getByRole('alertdialog', { name: 'Descartar' })
    expect(pregunta).toHaveTextContent('¿Descartar este gasto?')
    expect(within(pregunta).getByRole('button', { name: 'Seguir editando' })).toHaveFocus()

    // Escape again backs out of the question, not out of the panel.
    await userEvent.keyboard('{Escape}')
    expect(within(p).queryByRole('alertdialog')).toBeNull()
    expect(within(p).getByLabelText('Valor')).toHaveValue('12.000')

    await userEvent.click(within(p).getByRole('button', { name: 'Cerrar' }))
    await userEvent.click(within(p).getByRole('button', { name: 'Descartar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('the back gesture asks too, instead of leaving the page', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    act(() => {
      history.back()
    })
    await waitFor(() => expect(within(p).getByRole('alertdialog', { name: 'Descartar' })).toBeInTheDocument())
    await userEvent.click(within(p).getByRole('button', { name: 'Descartar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a value typed and erased again closes at once', async () => {
    montar(movimientos())
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    await userEvent.type(within(panel()).getByLabelText('Valor'), '5{Backspace}')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('autocomplete in the panel', () => {
  const conTextos: DatosDeMovimientos = {
    ...datos,
    movimientos: [
      ...datos.movimientos,
      { id: 'm9', tipo: 'expense', monto: 350000, fecha: '2026-10-05T15:00:00Z', cuentaId: 'efe', categoriaId: 'aseo', rubroId: 'hogar', comercio: 'Jardín Infantil', nota: 'Pensión jardín', },
    ],
  }

  it('suggests merchants and notes already used; picking one fills the field', async () => {
    montar(movimientos(undefined, conTextos))
    const p = await registrarGasto()

    await userEvent.clear(within(p).getByLabelText('Comercio'))
    await userEvent.type(within(p).getByLabelText('Comercio'), 'jar')
    await userEvent.click(within(p).getByRole('option', { name: 'Jardín Infantil' }))
    expect(within(p).getByLabelText('Comercio')).toHaveValue('Jardín Infantil')

    await userEvent.type(within(p).getByLabelText('Observaciones'), 'pens')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(within(p).getByLabelText('Observaciones')).toHaveValue('Pensión jardín')
    expect(within(p).queryByRole('listbox', { name: 'Sugerencias de observaciones' })).toBeNull()
  })

  it('the merchant puts the category it always had, and a picked one stays', async () => {
    const m = movimientos(undefined, conTextos)
    montar(m)
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    const p = panel()
    await userEvent.type(within(p).getByLabelText('Valor'), '350.000')
    await abrirDetalles(p)
    await userEvent.type(within(p).getByLabelText('Comercio'), 'jardin infantil')
    expect(within(p).getByRole('status')).toHaveTextContent(/como las veces anteriores en jardin infantil/)

    // Another name: the guess goes with it.
    await userEvent.type(within(p).getByLabelText('Comercio'), ' 2')
    expect(within(p).queryByText(/como las veces anteriores/)).toBeNull()
    await userEvent.type(within(p).getByLabelText('Comercio'), '{Backspace}{Backspace}')
    await userEvent.click(guardar(p))
    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', expect.objectContaining({ p_category_id: 'aseo' }))
  })

  it('a category the person picked is not replaced by the merchant', async () => {
    const m = movimientos(undefined, conTextos)
    montar(m)
    const p = await registrarGasto()
    await userEvent.clear(within(p).getByLabelText('Comercio'))
    await userEvent.type(within(p).getByLabelText('Comercio'), 'Jardín Infantil')
    expect(within(p).queryByText(/como las veces anteriores/)).toBeNull()
    await userEvent.click(guardar(p))
    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', expect.objectContaining({ p_category_id: 'frutas' }))
  })

  it('Escape hides the suggestions without closing the panel', async () => {
    montar(movimientos(undefined, conTextos))
    const p = await registrarGasto()
    await userEvent.type(within(p).getByLabelText('Observaciones'), 'pens')
    expect(within(p).getByRole('listbox', { name: 'Sugerencias de observaciones' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(within(p).queryByRole('listbox', { name: 'Sugerencias de observaciones' })).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('days off in the list', () => {
  it('Saturdays, Sundays and holidays get their own background, and a holiday says its name', async () => {
    const conFestivo: DatosDeMovimientos = {
      ...datos,
      movimientos: [
        ...datos.movimientos,
        { id: 'm8', tipo: 'expense', monto: 8600, fecha: '2026-10-12T17:37:00Z', cuentaId: 'efe', categoriaId: 'frutas', rubroId: 'hogar', comercio: 'Uber', nota: null },
      ],
    }
    montar(movimientos(undefined, conFestivo))
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    const grupo = (titulo: RegExp) => within(lista).getByRole('heading', { name: titulo }).closest('.dia')

    expect(grupo(/Sábado 24 oct/)).toHaveClass('no-habil')
    expect(grupo(/Lunes 12 oct/)).toHaveClass('no-habil')
    expect(within(lista).getByRole('heading', { name: /Lunes 12 oct/ })).toHaveTextContent('Día de la Raza')
    expect(grupo(/Martes 27 oct/)).not.toHaveClass('no-habil')
  })
})

describe('after reloading the page', () => {
  it('keeps the search, type, order, checked rubros and chosen days', async () => {
    const primera = montarYDevolver()
    let lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.type(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' }), 'agua')
    await userEvent.click(within(lista).getByRole('button', { name: 'Gastos' }))
    await userEvent.click(within(lista).getByRole('button', { name: 'Más recientes primero' }))
    await userEvent.click(within(lista).getByRole('checkbox', { name: 'Hogar' }))
    await userEvent.click(within(lista).getByRole('button', { name: '24 de octubre' }))
    primera.unmount()

    montarYDevolver()
    lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })

    expect(within(lista).getByRole('searchbox', { name: 'Buscar movimientos' })).toHaveValue('agua')
    expect(within(lista).getByRole('button', { name: 'Gastos' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(lista).getByRole('button', { name: /Más antiguos primero/ })).toBeInTheDocument()
    expect(within(lista).getByRole('checkbox', { name: 'Hogar' })).toBeChecked()
    expect(within(lista).getByRole('button', { name: '24 de octubre' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reopens the month that was open', async () => {
    const primera = montarYDevolver()
    await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(screen.getByRole('button', { name: 'Mes anterior' }))
    await screen.findByRole('region', { name: 'Movimientos de septiembre' })
    primera.unmount()

    montarYDevolver(null)

    expect(await screen.findByRole('region', { name: 'Movimientos de septiembre' })).toBeInTheDocument()
  })
})

function montarYDevolver(mesInicial: string | null = '2026-10') {
  window.localStorage.setItem('pestana-del-tablero', 'movimientos')
  return render(
    <ProveedorDeSesion cliente={auth}>
      <Tablero fuente={tablero()} movimientos={movimientos()} mesInicial={mesInicial ?? undefined} ahora={ahora} />
    </ProveedorDeSesion>,
  )
}

describe('the row menu', () => {
  const menuDe = async (comercio: RegExp) => {
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(await within(lista).findByRole('button', { name: new RegExp(`Más acciones de ${comercio.source}`) }))
    return screen.getByRole('menu')
  }

  it('the three dots offer Duplicar and Borrar; Duplicar opens the copy dated today', async () => {
    const m = movimientos()
    montar(m)
    const menu = await menuDe(/Aguacate/)

    expect(within(menu).getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['Duplicar', 'Borrar'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Duplicar' }))

    const p = panel()
    expect(within(p).getByRole('heading', { name: 'Duplicar movimiento' })).toBeInTheDocument()
    expect(within(p).getByLabelText('Comercio')).toHaveValue('Aguacate')
    expect(within(p).getByLabelText('Fecha')).toHaveTextContent('Hoy, 28 oct 2026')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Borrar asks first, then deletes through borrar_movimiento and reloads', async () => {
    const m = movimientos()
    montar(m)
    const menu = await menuDe(/Aguacate/)

    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Borrar' }))
    expect(m.ejecutar).not.toHaveBeenCalled()
    expect(within(menu).getByText('¿Borrar este movimiento?')).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('button', { name: 'Sí, borrar' }))

    expect(m.ejecutar).toHaveBeenCalledWith('borrar_movimiento', { p_id: 'm1' })
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
  })

  it('Cancelar, Escape or a click outside close the menu without deleting', async () => {
    const m = movimientos()
    montar(m)
    let menu = await menuDe(/Aguacate/)
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Borrar' }))
    await userEvent.click(within(menu).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('menu')).toBeNull()

    menu = await menuDe(/Aguacate/)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()

    await menuDe(/Aguacate/)
    await userEvent.click(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(m.ejecutar).not.toHaveBeenCalled()
  })

  it('a rejected delete says why and keeps the menu open', async () => {
    const m = movimientos(vi.fn(async () => {
      throw new ErrorDelServidor('Ese movimiento ya no existe', 'movimiento_no_encontrado')
    }))
    montar(m)
    const menu = await menuDe(/Aguacate/)
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Borrar' }))
    await userEvent.click(within(menu).getByRole('button', { name: 'Sí, borrar' }))

    expect(await within(menu).findByRole('alert')).toHaveTextContent('Ese movimiento ya no existe')
  })
})

describe('correcting a movement', () => {
  async function abrirAguacate(m: FuenteDeMovimientos) {
    montar(m)
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(await within(lista).findByRole('button', { name: /^(?!Más acciones).*Aguacate/ }))
    return panel()
  }

  it('the date says Hoy for today, and Escape closes its calendar without changing it', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    const fecha = within(p).getByLabelText('Fecha')
    expect(fecha).toHaveTextContent('Hoy, 28 oct 2026')

    await userEvent.click(fecha)
    expect(within(p).getByRole('grid')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    expect(within(p).queryByRole('grid')).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(fecha).toHaveTextContent('Hoy, 28 oct 2026')
  })

  it('Duplicar opens a new movement with the same fields and today as its date', async () => {
    const m = movimientos()
    const p = await abrirAguacate(m)

    await userEvent.click(within(p).getByRole('button', { name: 'Duplicar' }))

    const copia = panel()
    expect(within(copia).getByRole('heading', { name: 'Duplicar movimiento' })).toBeInTheDocument()
    expect(within(copia).getByLabelText('Valor')).toHaveValue('5.000')
    expect(within(copia).getByRole('button', { name: 'Frutas y verduras, de Hogar' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(copia).getByText('Mercado › Frutas y verduras')).toBeInTheDocument()
    expect(within(copia).getByRole('group', { name: 'Sale de' })).toHaveTextContent('Master Card BBVA')
    expect(within(copia).getByLabelText('Fecha')).toHaveTextContent('Hoy, 28 oct 2026')
    expect(within(copia).getByLabelText('Comercio')).toHaveValue('Aguacate')
    expect(within(copia).queryByRole('button', { name: 'Borrar' })).toBeNull()
    expect(m.ejecutar).not.toHaveBeenCalled()
  })

  it('the duplicate saves as a new movement on the date chosen, and leaves the original alone', async () => {
    const m = movimientos()
    const p = await abrirAguacate(m)
    await userEvent.click(within(p).getByRole('button', { name: 'Duplicar' }))
    const copia = panel()
    await userEvent.click(within(copia).getByLabelText('Fecha'))
    await userEvent.click(within(copia).getByRole('button', { name: /26 de octubre de 2026/ }))

    await userEvent.click(guardar(copia))

    expect(m.ejecutar).toHaveBeenCalledTimes(1)
    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', {
      p_household_id: 'h1',
      p_account_id: 'tc',
      p_kind: 'expense',
      p_amount: 5000,
      p_category_id: 'frutas',
      p_occurred_at: '2026-10-26T15:30:00-05:00',
      p_note: null,
      p_merchant_name: 'Aguacate',
      p_guardar_igual: false,
      p_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('a new movement has no Duplicar button', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    expect(within(p).queryByRole('button', { name: 'Duplicar' })).toBeNull()
  })

  it('the date calendar marks Colombian holidays, with their name', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    await userEvent.click(within(p).getByLabelText('Fecha'))

    const festivo = within(p).getByRole('button', { name: /12 de octubre de 2026.*festivo: Día de la Raza/ })
    expect(festivo.closest('td')).toHaveClass('festivo')
    expect(within(p).getByRole('button', { name: /13 de octubre de 2026/ }).closest('td')).not.toHaveClass('festivo')
  })

  it('opens the panel filled, titled Corregir movimiento', async () => {
    const p = await abrirAguacate(movimientos())

    expect(within(p).getByRole('heading', { name: 'Corregir movimiento' })).toBeInTheDocument()
    expect(within(p).getByLabelText('Valor')).toHaveValue('5.000')
    expect(within(p).getByRole('button', { name: 'Frutas y verduras, de Hogar' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(p).getByText('Mercado › Frutas y verduras')).toBeInTheDocument()
    expect(within(p).getByRole('group', { name: 'Sale de' })).toHaveTextContent('Master Card BBVA')
    expect(within(p).getByLabelText('Fecha')).toHaveTextContent('24 oct 2026')
    expect(within(p).getByLabelText('Comercio')).toHaveValue('Aguacate')
  })

  it('the merchant can be corrected too: only cambiar_comercio is called, trimmed', async () => {
    const m = movimientos()
    const p = await abrirAguacate(m)
    const comercio = within(p).getByLabelText('Comercio')
    expect(comercio).toBeEnabled()
    await userEvent.clear(comercio)
    await userEvent.type(comercio, '  Aguacates   del Sur ')
    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))

    expect(m.ejecutar).toHaveBeenCalledTimes(1)
    expect(m.ejecutar).toHaveBeenCalledWith('cambiar_comercio', { p_id: 'm1', p_merchant_name: 'Aguacates del Sur' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('a server without cambiar_comercio yet says the database needs its migration', async () => {
    const m = movimientos(async () => {
      throw traducirError({ code: 'PGRST202', message: 'Could not find the function public.cambiar_comercio' })
    })
    const p = await abrirAguacate(m)
    await userEvent.clear(within(p).getByLabelText('Comercio'))
    await userEvent.type(within(p).getByLabelText('Comercio'), 'Otro')
    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(p).findByRole('alert')).toHaveTextContent('falta aplicar la última migración')
  })

  it('saving calls only the functions of the fields that changed', async () => {
    const m = movimientos()
    const p = await abrirAguacate(m)
    const valor = within(p).getByLabelText('Valor')
    await userEvent.clear(valor)
    await userEvent.type(valor, '6000')
    await userEvent.type(within(p).getByLabelText('Observaciones'), 'Dos')

    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(m.ejecutar).toHaveBeenCalledTimes(2)
    expect(m.ejecutar).toHaveBeenCalledWith('cambiar_monto', { p_id: 'm1', p_amount: 6000 })
    expect(m.ejecutar).toHaveBeenCalledWith('cambiar_nota', { p_id: 'm1', p_note: 'Dos' })
    await waitFor(() => expect(m.cargar).toHaveBeenCalledTimes(2))
  })

  it('Borrar asks inside the panel before calling borrar_movimiento', async () => {
    const m = movimientos()
    const p = await abrirAguacate(m)

    await userEvent.click(within(p).getByRole('button', { name: 'Borrar' }))
    expect(m.ejecutar).not.toHaveBeenCalled()
    expect(within(p).getByText('¿Borrar este movimiento?')).toBeInTheDocument()
    await userEvent.click(within(p).getByRole('button', { name: 'Sí, borrar' }))

    expect(m.ejecutar).toHaveBeenCalledWith('borrar_movimiento', { p_id: 'm1' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('moves the focus into the panel and back to what opened it', async () => {
    montar(movimientos())
    const registrar = await screen.findByRole('button', { name: '+ Registrar' })
    await waitFor(() => expect(registrar).toBeEnabled())

    await userEvent.click(registrar)
    await screen.findByRole('dialog')
    expect(panel()).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(registrar).toHaveFocus())
  })
})

describe('choosing the category', () => {
  const sub = (id: string, nombre: string, padreId: string, extra: Partial<DatosDeMovimientos['categorias'][number]> = {}) => ({
    id, nombre, tipo: 'expense', nivel: 'subcategory', padreId, color: null, viva: true, ...extra,
  })
  const ajuste = idDelRubroDeAjuste('h1')
  const conArbol: DatosDeMovimientos = {
    ...datos,
    categorias: [
      ...datos.categorias.filter((c) => c.id !== 'sueldo'),
      { id: 'servicios', nombre: 'Servicios', tipo: 'expense', nivel: 'category', padreId: 'hogar', color: null, viva: true, orden: 2 },
      // sort_order, not the name, orders the leaves.
      sub('luz', 'Luz', 'servicios', { orden: 1 }),
      sub('agua', 'Agua', 'servicios', { orden: 2 }),
      { id: 'auto', nombre: 'Auto', tipo: 'expense', nivel: 'rubro', padreId: null, color: 'marino', viva: true, orden: 1 },
      { id: 'gasolina-c', nombre: 'Gasolina', tipo: 'expense', nivel: 'category', padreId: 'auto', color: null, viva: true },
      sub('gasolina', 'General', 'gasolina-c'),
      { id: 'viejo', nombre: 'Viejo', tipo: 'expense', nivel: 'rubro', padreId: null, color: null, viva: false },
      { id: 'viejo-c', nombre: 'Cosas', tipo: 'expense', nivel: 'category', padreId: 'viejo', color: null, viva: true },
      sub('viejo-s', 'Algo', 'viejo-c'),
      { id: ajuste, nombre: 'Ajustes', tipo: 'expense', nivel: 'rubro', padreId: null, color: null, viva: true },
      { id: 'aj-c', nombre: 'Ajuste de saldo', tipo: 'expense', nivel: 'category', padreId: ajuste, color: null, viva: true },
      sub('aj-s', 'General', 'aj-c'),
      { id: 'nomina-c', nombre: 'Nómina', tipo: 'income', nivel: 'category', padreId: 'ing', color: null, viva: true },
      { ...sub('sueldo', 'Sueldo', 'nomina-c'), tipo: 'income' },
    ],
  }

  async function abrirPanel(cargados: DatosDeMovimientos = conArbol, ejecutar?: FuenteDeMovimientos['ejecutar']) {
    const m = movimientos(ejecutar, cargados)
    montar(m)
    await userEvent.click(await screen.findByRole('button', { name: '+ Registrar' }))
    return { p: panel(), m }
  }
  const selector = (p: HTMLElement) => within(p).getByRole('region', { name: 'Todas las categorías' })
  const abrirMas = async (p: HTMLElement) => {
    await userEvent.click(within(p).getByRole('button', { name: 'Más' }))
    return selector(p)
  }

  it('asks ¿En qué fue? with the most used as shortcuts, then Más, and the short path below', async () => {
    const { p } = await abrirPanel()
    const atajos = within(p).getByRole('group', { name: '¿En qué fue?' })

    // One use each: the tie keeps the tree's order (sort_order, then name).
    expect(within(atajos).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Aseo, de Hogar',
      'Frutas y verduras, de Hogar',
      'Más',
    ])
    expect(within(p).getByText('Toca una, o «Más» para ver todas')).toBeInTheDocument()

    await userEvent.click(within(atajos).getByRole('button', { name: 'Aseo, de Hogar' }))

    expect(within(atajos).getByRole('button', { name: 'Aseo, de Hogar' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(p).getByText('Mercado › Aseo')).toBeInTheDocument()
  })

  it('with no history, shows the first leaf of each rubro', async () => {
    const { p } = await abrirPanel({ ...conArbol, movimientos: [] })
    const atajos = within(p).getByRole('group', { name: '¿En qué fue?' })
    expect(within(atajos).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Aseo, de Hogar',
      'Gasolina, de Auto',
      'Más',
    ])
  })

  it('two shortcuts with the same name each say whose they are', async () => {
    const { p } = await abrirPanel({
      ...conArbol,
      movimientos: [],
      categorias: [
        ...conArbol.categorias,
        { id: 'aseo-auto', nombre: 'Aseo', tipo: 'expense', nivel: 'category', padreId: 'auto', color: null, viva: true, orden: 0 },
        sub('aseo-auto-g', 'General', 'aseo-auto'),
      ],
    })
    const atajos = within(p).getByRole('group', { name: '¿En qué fue?' })
    const aseos = within(atajos).getAllByRole('button', { name: /^Aseo, de / })
    expect(aseos.map((b) => b.querySelector('.atajo-rubro')?.textContent).sort()).toEqual(['Auto', 'Hogar'])
    // A name that does not repeat says nothing more.
    expect(within(atajos).getByRole('button', { name: 'Más' }).querySelector('.atajo-rubro')).toBeNull()
  })

  it('Enter in the amount with no category yet only closes the keyboard; nothing is saved or blamed', async () => {
    const { p, m } = await abrirPanel()
    const valor = within(p).getByLabelText('Valor')
    expect(valor).toHaveAttribute('inputmode', 'numeric')
    await userEvent.type(valor, '15000{Enter}')
    expect(valor).not.toHaveFocus()
    expect(m.ejecutar).not.toHaveBeenCalled()
    expect(within(p).queryByRole('alert')).toBeNull()
  })

  it('Más opens the picker on the first rubro; the pills switch rubro; archived and adjustment rubros never show', async () => {
    const { p } = await abrirPanel()
    const s = await abrirMas(p)

    expect(within(s).getByRole('searchbox', { name: 'Buscar categoría' })).toBeInTheDocument()
    const pills = within(s).getByRole('group', { name: 'Rubros' })
    expect(within(pills).getAllByRole('button').map((b) => b.textContent)).toEqual(['Hogar', 'Auto'])
    expect(within(pills).getByRole('button', { name: 'Hogar' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(s).getByRole('heading', { name: 'Hogar · 4 opciones' })).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: /^Mercado.*2 subcategorías/ })).toHaveAttribute('aria-expanded', 'false')
    expect(within(s).getByRole('button', { name: /^Servicios.*2 subcategorías/ })).toBeInTheDocument()

    await userEvent.click(within(pills).getByRole('button', { name: 'Auto' }))

    expect(within(pills).getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(s).getByRole('heading', { name: 'Auto · 1 opción' })).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: 'Gasolina' })).not.toHaveAttribute('aria-expanded')
    expect(within(s).queryByRole('button', { name: /Mercado/ })).toBeNull()
  })

  it('a category opens into its subcategories, one open at a time, in sort_order', async () => {
    const { p } = await abrirPanel()
    const s = await abrirMas(p)
    const mercado = within(s).getByRole('button', { name: /^Mercado/ })
    const servicios = within(s).getByRole('button', { name: /^Servicios/ })

    await userEvent.click(mercado)
    expect(mercado).toHaveAttribute('aria-expanded', 'true')
    expect(within(s).getByRole('button', { name: 'Aseo' })).toBeInTheDocument()

    await userEvent.click(servicios)
    expect(mercado).toHaveAttribute('aria-expanded', 'false')
    expect(within(s).queryByRole('button', { name: 'Aseo' })).toBeNull()
    const hojas = within(s).getAllByRole('button').filter((b) => ['Luz', 'Agua'].includes(b.textContent ?? ''))
    expect(hojas.map((b) => b.textContent)).toEqual(['Luz', 'Agua'])

    await userEvent.click(servicios)
    expect(servicios).toHaveAttribute('aria-expanded', 'false')
    expect(within(s).queryByRole('button', { name: 'Luz' })).toBeNull()
  })

  it('picking a subcategory closes the picker, puts it first among the shortcuts and saves it', async () => {
    const { p, m } = await abrirPanel()
    const s = await abrirMas(p)
    await userEvent.click(within(s).getByRole('button', { name: /^Servicios/ }))

    await userEvent.click(within(s).getByRole('button', { name: 'Agua' }))

    expect(within(p).queryByRole('region', { name: 'Todas las categorías' })).toBeNull()
    const atajos = within(p).getByRole('group', { name: '¿En qué fue?' })
    expect(within(atajos).getAllByRole('button')[0]).toHaveAccessibleName('Agua, de Hogar')
    expect(within(atajos).getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true')
    expect(within(p).getByText('Servicios › Agua')).toBeInTheDocument()

    await userEvent.type(within(p).getByLabelText('Valor'), '30000')
    await userEvent.click(guardar(p))
    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', {
      p_household_id: 'h1',
      p_account_id: 'efe',
      p_kind: 'expense',
      p_amount: 30000,
      p_category_id: 'agua',
      p_occurred_at: '2026-10-28T15:30:00-05:00',
      p_note: null,
      p_merchant_name: null,
      p_guardar_igual: false,
      p_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
  })

  it('a category whose only leaf is General is chosen in one tap, and reads Rubro › Categoría', async () => {
    const { p, m } = await abrirPanel()
    const s = await abrirMas(p)
    await userEvent.click(within(within(s).getByRole('group', { name: 'Rubros' })).getByRole('button', { name: 'Auto' }))

    await userEvent.click(within(s).getByRole('button', { name: 'Gasolina' }))

    expect(within(p).queryByRole('region', { name: 'Todas las categorías' })).toBeNull()
    expect(within(p).getByText('Auto › Gasolina')).toBeInTheDocument()
    await userEvent.type(within(p).getByLabelText('Valor'), '50000')
    await userEvent.click(guardar(p))
    expect(m.ejecutar).toHaveBeenCalledWith('registrar_movimiento', expect.objectContaining({ p_category_id: 'gasolina' }))
  })

  it('the search lists matches flat across rubros, without pills, and says when none match', async () => {
    const { p } = await abrirPanel()
    const s = await abrirMas(p)
    const buscar = within(s).getByRole('searchbox', { name: 'Buscar categoría' })

    await userEvent.type(buscar, 'GASOLÍNA')
    expect(within(s).queryByRole('group', { name: 'Rubros' })).toBeNull()
    expect(within(s).getByRole('button', { name: /^Gasolina.*Auto$/ })).toBeInTheDocument()

    await userEvent.clear(buscar)
    await userEvent.type(buscar, 'merc')
    expect(within(s).getByRole('button', { name: /^Frutas y verduras.*Hogar › Mercado/ })).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: /^Aseo.*Hogar › Mercado/ })).toBeInTheDocument()

    await userEvent.type(buscar, 'zzz')
    expect(
      within(s).getByText('No hay categorías que coincidan. Puedes crearla en Secciones › Categorías.'),
    ).toBeInTheDocument()
  })

  it('opens on the chosen category, with its check', async () => {
    const { p } = await abrirPanel()
    await userEvent.click(within(p).getByRole('button', { name: 'Aseo, de Hogar' }))
    const s = await abrirMas(p)

    expect(within(s).getByRole('button', { name: /^Mercado/ })).toHaveAttribute('aria-expanded', 'true')
    expect(within(s).getByRole('button', { name: 'Aseo' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(s).getByRole('button', { name: 'Frutas y verduras' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('a correction whose category was archived still shows it as chosen', async () => {
    const archivada: DatosDeMovimientos = {
      ...datos,
      categorias: datos.categorias.map((c) => (c.id === 'mercado' ? { ...c, viva: false } : c)),
    }
    montar(movimientos(undefined, archivada))
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(await within(lista).findByRole('button', { name: /^(?!Más acciones).*Aguacate/ }))

    expect(within(panel()).getByText('Mercado › Frutas y verduras')).toBeInTheDocument()
    expect(within(panel()).queryByRole('button', { name: 'Frutas y verduras, de Hogar' })).toBeNull()
  })

  it('Escape closes the picker and leaves the panel open', async () => {
    const { p } = await abrirPanel()
    await abrirMas(p)
    await userEvent.click(within(p).getByRole('searchbox', { name: 'Buscar categoría' }))

    await userEvent.keyboard('{Escape}')

    expect(within(p).queryByRole('region', { name: 'Todas las categorías' })).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('an income asks ¿De dónde viene?, offers income categories and clears an expense one', async () => {
    const { p } = await abrirPanel()
    await userEvent.click(within(p).getByRole('button', { name: 'Aseo, de Hogar' }))

    await userEvent.click(within(p).getByRole('button', { name: 'Ingreso' }))

    const atajos = within(p).getByRole('group', { name: '¿De dónde viene?' })
    expect(within(atajos).getByRole('button', { name: 'Sueldo, de Ingresos' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(p).getByText('Toca una, o «Más» para ver todas')).toBeInTheDocument()
    const s = await abrirMas(p)
    expect(within(within(s).getByRole('group', { name: 'Rubros' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Ingresos'])
  })
})

describe('a receipt as evidence of a new movement', () => {
  function facturas(sobre: Partial<FuenteDeFacturas> = {}): FuenteDeFacturas {
    return {
      subir: vi.fn(async () => {}),
      leer: vi.fn(async () => {}),
      consultar: vi.fn(async () => ({ estado: 'uploaded', error: null, ocr: null, qr: null, items: [] })),
      vincular: vi.fn(async () => {}),
      ...sobre,
    }
  }
  function montarConFacturas(m: FuenteDeMovimientos, f: FuenteDeFacturas) {
    window.localStorage.setItem('pestana-del-tablero', 'movimientos')
    render(
      <ProveedorDeSesion cliente={auth}>
        <Tablero fuente={tablero()} movimientos={m} facturas={f} mesInicial="2026-10" ahora={ahora} />
      </ProveedorDeSesion>,
    )
  }
  const archivo = () => new File(['x'], 'recibo-luz.pdf', { type: 'application/pdf' })

  it('uploads the chosen file, registers the movement, then links the receipt to it', async () => {
    const orden: string[] = []
    const m = movimientos(async (funcion) => void orden.push(funcion))
    const f = facturas({
      subir: vi.fn(async () => void orden.push('subir')),
      vincular: vi.fn(async () => void orden.push('vincular')),
    })
    montarConFacturas(m, f)
    const p = await registrarGasto()

    await userEvent.upload(within(p).getByLabelText('Factura o comprobante'), archivo())
    expect(within(p).getByText('recibo-luz.pdf')).toBeInTheDocument()
    await userEvent.click(guardar(p))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(orden).toEqual(['subir', 'registrar_movimiento', 'vincular'])
    const [reciboId, enviado] = vi.mocked(f.subir).mock.calls[0]
    expect(enviado.name).toBe('recibo-luz.pdf')
    const idMovimiento = vi.mocked(m.ejecutar).mock.calls[0][1].p_id
    expect(f.vincular).toHaveBeenCalledWith(idMovimiento, reciboId)
  })

  it('a copied image pasted with Ctrl+V becomes the receipt, and is uploaded on save', async () => {
    const m = movimientos()
    const f = facturas()
    montarConFacturas(m, f)
    const p = await registrarGasto()
    expect(within(p).getByText(/pega una captura con Ctrl\+V/)).toBeInTheDocument()

    const captura = new File(['png'], 'image.png', { type: 'image/png' })
    fireEvent.paste(within(p).getByLabelText('Observaciones'), { clipboardData: { files: [captura], types: ['Files'] } })

    expect(within(p).getByText('captura.png')).toBeInTheDocument()
    await userEvent.click(guardar(p))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const [, enviado] = vi.mocked(f.subir).mock.calls[0]
    expect(enviado.type).toBe('image/png')
    expect(enviado.name).toBe('captura.png')
  })

  it('pasting text keeps working as text, and attaches nothing', async () => {
    const f = facturas()
    montarConFacturas(movimientos(), f)
    const p = await registrarGasto()
    fireEvent.paste(within(p).getByLabelText('Observaciones'), { clipboardData: { files: [], types: ['text/plain'], getData: () => 'hola' } })
    expect(within(p).getByText('Adjuntar foto o PDF')).toBeInTheDocument()
  })

  it('Quitar drops the file, and then nothing is uploaded', async () => {
    const m = movimientos()
    const f = facturas()
    montarConFacturas(m, f)
    const p = await registrarGasto()

    await userEvent.upload(within(p).getByLabelText('Factura o comprobante'), archivo())
    await userEvent.click(within(p).getByRole('button', { name: 'Quitar la factura' }))
    expect(within(p).queryByText('recibo-luz.pdf')).toBeNull()
    await userEvent.click(guardar(p))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(f.subir).not.toHaveBeenCalled()
    expect(f.vincular).not.toHaveBeenCalled()
  })

  it('rejects a file it cannot keep before uploading anything', async () => {
    const f = facturas()
    montarConFacturas(movimientos(), f)
    const p = await registrarGasto()

    await userEvent.upload(within(p).getByLabelText('Factura o comprobante'), new File(['x'], 'foto.gif', { type: 'image/gif' }), {
      applyAccept: false,
    })

    expect(within(p).getByRole('alert')).toHaveTextContent('Sube una foto JPG o PNG, o un PDF de hasta 10 MB.')
    expect(within(p).queryByText('foto.gif')).toBeNull()
  })

  it('a failed upload registers nothing and keeps the panel open', async () => {
    const m = movimientos()
    const f = facturas({ subir: vi.fn(async () => Promise.reject(new Error('red'))) })
    montarConFacturas(m, f)
    const p = await registrarGasto()

    await userEvent.upload(within(p).getByLabelText('Factura o comprobante'), archivo())
    await userEvent.click(guardar(p))

    expect(await within(p).findByRole('alert')).toHaveTextContent(
      'No se pudo subir la factura. Revisa la conexión e intenta de nuevo.',
    )
    expect(m.ejecutar).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('when only the link fails, a retry links again without registering twice', async () => {
    const m = movimientos()
    const vincular = vi.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(undefined)
    const f = facturas({ vincular })
    montarConFacturas(m, f)
    const p = await registrarGasto()

    await userEvent.upload(within(p).getByLabelText('Factura o comprobante'), archivo())
    await userEvent.click(guardar(p))

    expect(await within(p).findByRole('alert')).toHaveTextContent(
      'El movimiento quedó guardado, pero la factura no quedó pegada. Intenta de nuevo.',
    )
    await userEvent.click(guardar(p))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(m.ejecutar).toHaveBeenCalledTimes(1)
    expect(f.subir).toHaveBeenCalledTimes(1)
    expect(vincular).toHaveBeenCalledTimes(2)
  })

  it('offers no receipt without a receipt source, nor while correcting', async () => {
    montar(movimientos())
    const p = await registrarGasto()
    expect(within(p).queryByLabelText('Factura o comprobante')).toBeNull()
  })
})

describe('seeing the receipt of a movement', () => {
  const conFactura: DatosDeMovimientos = {
    ...datos,
    movimientos: datos.movimientos.map((m) => (m.id === 'm1' ? { ...m, reciboId: 'r1' } : m)),
  }
  const menuDe = async (comercio: RegExp) => {
    const lista = await screen.findByRole('region', { name: 'Movimientos de octubre' })
    await userEvent.click(await within(lista).findByRole('button', { name: new RegExp(`Más acciones de ${comercio.source}`) }))
    return screen.getByRole('menu')
  }

  it('the three dots offer Ver factura first when the movement has one, and it shows the photo', async () => {
    const m = movimientos(undefined, conFactura)
    m.factura = vi.fn(async () => ({ url: 'https://firmada/r1.jpg', pdf: false }))
    montar(m)
    const menu = await menuDe(/Aguacate/)

    expect(within(menu).getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['Ver factura', 'Duplicar', 'Borrar'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Ver factura' }))

    const visor = await screen.findByRole('dialog', { name: 'Factura de Aguacate' })
    expect(m.factura).toHaveBeenCalledWith('r1')
    expect(await within(visor).findByRole('img', { name: 'La foto de la factura' })).toHaveAttribute('src', 'https://firmada/r1.jpg')
    expect(within(visor).getByRole('link', { name: 'Abrir en otra pestaña' })).toHaveAttribute('href', 'https://firmada/r1.jpg')

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Factura de Aguacate' })).toBeNull()
  })

  it('a PDF receipt shows in the PDF viewer', async () => {
    const m = movimientos(undefined, conFactura)
    m.factura = vi.fn(async () => ({ url: 'https://firmada/r1.pdf', pdf: true }))
    montar(m)
    await userEvent.click(within(await menuDe(/Aguacate/)).getByRole('menuitem', { name: 'Ver factura' }))

    const visor = await screen.findByRole('dialog', { name: 'Factura de Aguacate' })
    await waitFor(() => expect(visor.querySelector('object[type="application/pdf"]')).toHaveAttribute('data', 'https://firmada/r1.pdf'))
  })

  it('says so when the receipt cannot be opened, and ✕ closes', async () => {
    const m = movimientos(undefined, conFactura)
    m.factura = vi.fn(async () => Promise.reject(new Error('red')))
    montar(m)
    await userEvent.click(within(await menuDe(/Aguacate/)).getByRole('menuitem', { name: 'Ver factura' }))

    const visor = await screen.findByRole('dialog', { name: 'Factura de Aguacate' })
    expect(await within(visor).findByRole('alert')).toHaveTextContent('No se pudo abrir la factura. Intenta de nuevo.')
    await userEvent.click(within(visor).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog', { name: 'Factura de Aguacate' })).toBeNull()
  })

  it('a movement without a receipt keeps only Duplicar and Borrar', async () => {
    const m = movimientos(undefined, conFactura)
    m.factura = vi.fn()
    montar(m)
    const menu = await menuDe(/Empresa/)
    expect(within(menu).getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['Duplicar', 'Borrar'])
  })
})

describe('refunds in the list and the panel', () => {
  const vivo = { tipo: 'income', anulada: false, borrada: false }
  // The TV: $4.000.000 paid in cash, $300.000 given back.
  const conDevolucion = (cuentaId = 'efe'): DatosDeMovimientos => ({
    ...datos,
    movimientos: [
      {
        id: 'tv', tipo: 'expense', monto: 4000000, fecha: '2026-10-05T15:00:00Z', cuentaId, categoriaId: 'aseo', rubroId: 'hogar',
        comercio: 'TV', nota: null, devoluciones: [{ id: 'd1', monto: 300000, ...vivo }],
      },
      {
        id: 'd1', tipo: 'income', monto: 300000, fecha: '2026-10-20T15:00:00Z', cuentaId, categoriaId: 'aseo', rubroId: 'hogar',
        comercio: 'TV', nota: 'Llegó rayado',
        reversa: { tipo: 'expense', anulada: false, borrada: false, comercio: 'TV', nota: null, id: 'tv', monto: 4000000, devoluciones: [{ id: 'd1', monto: 300000, ...vivo }] },
      },
    ],
  })
  const lista = () => screen.findByRole('region', { name: 'Movimientos de octubre' })
  const filas = (l: HTMLElement) => within(l).getAllByRole('listitem')

  it('the search finds refunds by «devolución»', async () => {
    montar(movimientos(undefined, conDevolucion()))
    const l = await lista()
    await userEvent.type(within(l).getByRole('searchbox', { name: 'Buscar movimientos' }), 'devolucion')
    expect(filas(l)).toHaveLength(1)
    expect(filas(l)[0]).toHaveTextContent('Devolución · TV')
  })

  it('a refund corrects only amount, date and note, within what is left to give back', async () => {
    const m = movimientos(undefined, conDevolucion())
    montar(m)
    await userEvent.click(await within(await lista()).findByRole('button', { name: /^(?!Más acciones).*Devolución · TV/ }))
    const p = panel()
    expect(within(p).queryByRole('searchbox', { name: 'Buscar categoría' })).toBeNull()
    expect(within(p).queryByRole('button', { name: 'Otra…' })).toBeNull()
    expect(within(p).queryByLabelText('Comercio')).toBeNull()
    expect(within(p).getByText(/la cuenta y la categoría son las de la compra/)).toBeInTheDocument()

    const valor = within(p).getByLabelText('Valor')
    await userEvent.clear(valor)
    await userEvent.type(valor, '4100000')
    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(p).findByRole('alert')).toHaveTextContent('La devolución no puede pasar de lo que falta por devolver ($4.000.000)')
    expect(m.ejecutar).not.toHaveBeenCalled()

    await userEvent.clear(valor)
    await userEvent.type(valor, '400000')
    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))
    expect(m.ejecutar).toHaveBeenCalledWith('cambiar_monto', { p_id: 'd1', p_amount: 400000 })
  })

  it('a refunded purchase keeps its account and category, and is not deleted', async () => {
    const m = movimientos(undefined, conDevolucion())
    montar(m)
    const l = await lista()
    await userEvent.click(await within(l).findByRole('button', { name: /Más acciones de TV/ }))
    const menu = screen.getByRole('menu')
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Borrar' }))
    await userEvent.click(within(menu).getByRole('button', { name: 'Sí, borrar' }))
    expect(await within(menu).findByRole('alert')).toHaveTextContent('Primero borra sus devoluciones')
    expect(m.ejecutar).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(within(l).getByRole('button', { name: /^(?!Más acciones)TV/ }))
    const p = panel()
    expect(within(p).queryByRole('button', { name: 'Otra…' })).toBeNull()
    expect(within(p).queryByRole('searchbox', { name: 'Buscar categoría' })).toBeNull()
    expect(within(p).getByText(/tiene devoluciones/)).toBeInTheDocument()
    await userEvent.click(within(p).getByRole('button', { name: 'Borrar' }))
    await userEvent.click(within(p).getByRole('button', { name: 'Sí, borrar' }))
    expect(await within(p).findByRole('alert')).toHaveTextContent('Primero borra sus devoluciones')
    expect(m.ejecutar).not.toHaveBeenCalled()
  })
  it('a card refund corrects amount, date and deletion only from the phone', async () => {
    const m = movimientos(undefined, conDevolucion('tc'))
    montar(m)
    const l = await lista()
    await userEvent.click(await within(l).findByRole('button', { name: /^(?!Más acciones).*Devolución · TV/ }))
    const p = panel()
    const valor = within(p).getByLabelText('Valor')
    await userEvent.clear(valor)
    await userEvent.type(valor, '200000')
    await userEvent.click(within(p).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(p).findByRole('alert')).toHaveTextContent('Corrige esta devolución desde el celular.')
    await userEvent.click(within(p).getByRole('button', { name: 'Borrar' }))
    await userEvent.click(within(p).getByRole('button', { name: 'Sí, borrar' }))
    expect(await within(p).findByRole('alert')).toHaveTextContent('Borra esta devolución desde el celular.')
    expect(m.ejecutar).not.toHaveBeenCalled()
  })

  it('a refund offers no Duplicar in its panel', async () => {
    montar(movimientos(undefined, conDevolucion()))
    await userEvent.click(await within(await lista()).findByRole('button', { name: /^(?!Más acciones).*Devolución · TV/ }))
    expect(within(panel()).queryByRole('button', { name: 'Duplicar' })).toBeNull()
  })

  it('a refund offers no Duplicar in its row menu, an ordinary movement still does', async () => {
    montar(movimientos(undefined, conDevolucion()))
    const l = await lista()
    await userEvent.click(await within(l).findByRole('button', { name: /Más acciones de Devolución · TV/ }))
    expect(within(l).queryByRole('menuitem', { name: 'Duplicar' })).toBeNull()
    expect(within(l).getByRole('menuitem', { name: 'Borrar' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    const otra = within(l).getAllByRole('button', { name: /Más acciones de (?!Devolución)/ })[0]
    await userEvent.click(otra)
    expect(within(l).getByRole('menuitem', { name: 'Duplicar' })).toBeInTheDocument()
  })
})
