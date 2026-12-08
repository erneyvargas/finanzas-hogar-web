import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import type { ClienteDeAuth } from './sesion'
import type { FuenteDelTablero } from '../tablero/fuente'

const sinDatos: FuenteDelTablero = {
  cargar: async () => ({ hogarId: 'h1', datos: { movimientos: [], partes: [], categorias: [] } }),
}

/** A fake of the slice of supabase-js auth the app uses. */
function clienteFalso(opciones: { conSesion?: boolean; error?: string } = {}) {
  let alCambiar: ((sesion: unknown) => void) | null = null
  const sesion = { user: { email: 'erney@example.com' } }
  const cliente: ClienteDeAuth = {
    getSession: vi.fn(async () => ({
      data: { session: opciones.conSesion ? sesion : null },
    })),
    onAuthStateChange: vi.fn((cb) => {
      alCambiar = (s) => cb('SIGNED_IN', s)
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    signInWithPassword: vi.fn(async () => {
      if (opciones.error) return { error: { message: opciones.error } }
      alCambiar?.(sesion)
      return { error: null }
    }),
    signInWithOAuth: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {
      alCambiar?.(null)
      return { error: null }
    }),
  }
  return cliente
}

describe('signing in', () => {
  it('without a session shows the sign-in form, not the dashboard', async () => {
    render(<App cliente={clienteFalso()} fuente={sinDatos} />)

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByText(/erney@example.com/)).not.toBeInTheDocument()
  })

  it('signs in with the same email and password as the phone app', async () => {
    const cliente = clienteFalso()
    render(<App cliente={cliente} fuente={sinDatos} />)

    await userEvent.type(await screen.findByLabelText('Correo'), 'erney@example.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreta')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(cliente.signInWithPassword).toHaveBeenCalledWith({
      email: 'erney@example.com',
      password: 'secreta',
    })
    expect(await screen.findByText(/erney@example.com/)).toBeInTheDocument()
  })

  it('says plainly when the email or password is wrong', async () => {
    render(<App cliente={clienteFalso({ error: 'Invalid login credentials' })} fuente={sinDatos} />)

    await userEvent.type(await screen.findByLabelText('Correo'), 'erney@example.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Correo o contraseña incorrectos.',
    )
  })

  it('an existing session goes straight in, and signing out comes back', async () => {
    const cliente = clienteFalso({ conSesion: true })
    render(<App cliente={cliente} fuente={sinDatos} />)

    expect(await screen.findByText(/erney@example.com/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument(),
    )
    expect(cliente.signOut).toHaveBeenCalled()
  })

  it('Mostrar shows the password as typed, and Ocultar hides it again', async () => {
    render(<App cliente={clienteFalso()} fuente={sinDatos} />)
    const clave = await screen.findByLabelText('Contraseña')
    expect(clave).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(clave).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(clave).toHaveAttribute('type', 'password')
  })

  it('signs in with Google and comes back to the web', async () => {
    const cliente = clienteFalso()
    render(<App cliente={cliente} fuente={sinDatos} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Entrar con Google' }))

    expect(cliente.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: window.location.origin + import.meta.env.BASE_URL },
    })
  })

  it('says so when Google sign-in cannot start', async () => {
    const cliente = clienteFalso()
    cliente.signInWithOAuth = vi.fn(async () => ({
      error: { message: 'Unsupported provider: provider is not enabled' },
    }))
    render(<App cliente={cliente} fuente={sinDatos} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Entrar con Google' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La entrada con Google no está activada todavía.',
    )
  })
})

describe('Ajustes', () => {
  function conPerfil() {
    const cliente = clienteFalso({ conSesion: true })
    cliente.getSession = vi.fn(async () => ({
      data: { session: { user: { email: 'erney@example.com', user_metadata: { full_name: 'Erney Vargas' } } } },
    }))
    cliente.updateUser = vi.fn(async () => ({ error: null }))
    return cliente
  }

  it('shows the Google name and saves a new one to the account', async () => {
    const cliente = conPerfil()
    render(<App cliente={cliente} fuente={sinDatos} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ajustes' }))
    const panel = screen.getByRole('dialog', { name: 'Ajustes' })
    const campo = within(panel).getByLabelText('Nombre')
    expect(campo).toHaveValue('Erney Vargas')
    expect(within(panel).getByText('EV')).toBeInTheDocument()

    await userEvent.clear(campo)
    await userEvent.type(campo, 'Erney')
    await userEvent.click(within(panel).getByRole('button', { name: 'Guardar' }))
    expect(cliente.updateUser).toHaveBeenCalledWith({ data: { nombre: 'Erney' } })
    expect(await within(panel).findByText('Nombre guardado.')).toBeInTheDocument()
  })

  it('the theme is chosen here and kept on the device', async () => {
    render(<App cliente={conPerfil()} fuente={sinDatos} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ajustes' }))
    const tema = screen.getByRole('group', { name: 'Tema' })
    expect(within(tema).getByRole('button', { name: 'Automático' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(tema).getByRole('button', { name: 'Oscuro' }))
    expect(document.documentElement.dataset.tema).toBe('oscuro')
    expect(localStorage.getItem('tema')).toBe('oscuro')

    await userEvent.click(within(tema).getByRole('button', { name: 'Automático' }))
    expect(document.documentElement.dataset.tema).toBeUndefined()
    expect(localStorage.getItem('tema')).toBeNull()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Ajustes' })).toBeNull()
  })

  it('signing out forgets the cached photo links', async () => {
    localStorage.setItem('fotos-firmadas', '{"a.jpg":"https://x/a.jpg"}')
    const cliente = conPerfil()
    render(<App cliente={cliente} fuente={sinDatos} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ajustes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir de la cuenta' }))
    expect(cliente.signOut).toHaveBeenCalled()
    await waitFor(() => expect(localStorage.getItem('fotos-firmadas')).toBeNull())
  })

  it('a session that ends by itself (another tab, an expired token) also forgets the cached photos', async () => {
    localStorage.setItem('fotos-firmadas', '{"a.jpg":"https://x/a.jpg"}')
    let avisar: ((evento: string, sesion: unknown) => void) | null = null
    const cliente = conPerfil()
    cliente.onAuthStateChange = vi.fn((cb) => {
      avisar = cb
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    })
    render(<App cliente={cliente} fuente={sinDatos} />)
    await screen.findByRole('button', { name: 'Ajustes' })
    act(() => avisar!('SIGNED_OUT', null))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    await waitFor(() => expect(localStorage.getItem('fotos-firmadas')).toBeNull())
  })

  it('closed after opening it from the ⋯ menu, the focus goes back to the ⋯', async () => {
    render(<App cliente={conPerfil()} fuente={sinDatos} />)
    const mas = await screen.findByRole('button', { name: 'Más opciones' })
    await userEvent.click(mas)
    const menu = mas.parentElement!.querySelector('.menu-de-la-barra-lista') as HTMLElement
    await userEvent.click(within(menu).getByRole('button', { name: 'Ajustes' }))
    expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Ajustes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Más opciones' })).toHaveFocus()
  })
})
