import { olvidarFotosEnCache } from '../core/fotosEnCache'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

/** The signed-in user, as much as the screens need. */
export interface Usuario {
  email: string | null
  /** The name this person gave in Ajustes, else the one Google sent. */
  nombre: string | null
  /** Google's profile photo, when the account came from Google. */
  foto: string | null
}

/**
 * The slice of supabase-js auth the app uses. Typed here, and not as the
 * whole `SupabaseClient`, so tests pass a small fake.
 */
export interface ClienteDeAuth {
  getSession(): Promise<{ data: { session: unknown } }>
  onAuthStateChange(cb: (evento: string, sesion: unknown) => void): {
    data: { subscription: { unsubscribe(): void } }
  }
  signInWithPassword(credenciales: {
    email: string
    password: string
  }): Promise<{ error: { message: string } | null }>
  signInWithOAuth(credenciales: {
    provider: 'google'
    options: { redirectTo: string }
  }): Promise<{ error: { message: string } | null }>
  signOut(): Promise<{ error: unknown }>
  /** Writes the account's own metadata (the name). Optional: without it, the name cannot be changed. */
  updateUser?(atributos: { data: Record<string, unknown> }): Promise<{ data?: { user?: unknown } | null; error: { message: string } | null }>
}

interface EstadoDeSesion {
  /** `undefined` while the stored session is still being read. */
  usuario: Usuario | null | undefined
  entrar(correo: string, clave: string): Promise<string | null>
  /** Leaves for Google and comes back signed in; a message when it cannot start. */
  entrarConGoogle(): Promise<string | null>
  salir(): Promise<void>
  /** Saves the name shown in the app; a message when it cannot. Absent when the client cannot. */
  guardarNombre?(nombre: string): Promise<string | null>
}

const Contexto = createContext<EstadoDeSesion | null>(null)

function usuarioDe(sesion: unknown): Usuario | null {
  const s = sesion as { user?: { email?: string | null; user_metadata?: Record<string, unknown> } } | null
  if (!s?.user) return null
  const meta = s.user.user_metadata ?? {}
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  return {
    email: s.user.email ?? null,
    nombre: texto(meta.nombre) ?? texto(meta.full_name) ?? texto(meta.name),
    foto: texto(meta.avatar_url) ?? texto(meta.picture),
  }
}

/** What the user reads when signing in fails, in plain words. */
export function mensajeDeEntrada(error: string): string {
  if (/invalid login credentials/i.test(error)) return 'Correo o contraseña incorrectos.'
  if (/email not confirmed/i.test(error)) return 'Confirma tu correo antes de entrar.'
  if (/fetch|network/i.test(error)) return 'No hay conexión con el servidor. Revisa tu internet.'
  if (/provider is not enabled|unsupported provider/i.test(error))
    return 'La entrada con Google no está activada todavía.'
  return 'No se pudo entrar. Intenta de nuevo.'
}

export function ProveedorDeSesion({
  cliente,
  children,
}: {
  cliente: ClienteDeAuth
  children: ReactNode
}) {
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined)

  useEffect(() => {
    let vivo = true
    cliente.getSession().then(({ data }) => {
      if (vivo) setUsuario(usuarioDe(data.session))
    })
    const { data } = cliente.onAuthStateChange((evento, sesion) => {
      setUsuario(usuarioDe(sesion))
      // Signed out here, in another tab or by an expired token: the household's pictures go too.
      if (evento === 'SIGNED_OUT') void olvidarFotosEnCache()
    })
    return () => {
      vivo = false
      data.subscription.unsubscribe()
    }
  }, [cliente])

  const valor: EstadoDeSesion = {
    usuario,
    async entrar(correo, clave) {
      const { error } = await cliente.signInWithPassword({
        email: correo.trim(),
        password: clave,
      })
      return error ? mensajeDeEntrada(error.message) : null
    },
    async entrarConGoogle() {
      // Back to the site root (the Pages base path): Supabase returns a
      // `?code=` the client exchanges on load (PKCE, see core/supabase.ts),
      // which does not clash with the `#/` routes.
      const { error } = await cliente.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + import.meta.env.BASE_URL },
      })
      return error ? mensajeDeEntrada(error.message) : null
    },
    async salir() {
      try {
        await cliente.signOut()
      } finally {
        await olvidarFotosEnCache()
      }
    },
    guardarNombre: cliente.updateUser
      ? async (nombre) => {
          const limpio = nombre.trim()
          const { data, error } = await cliente.updateUser!({ data: { nombre: limpio } })
          if (error) return /fetch|network/i.test(error.message) ? 'No hay conexión con el servidor. Revisa tu internet.' : 'No se pudo guardar el nombre.'
          // The auth event brings it too; this shows it at once, also where no event comes,
          // read the same way (a cleared name falls back to Google's).
          const nuevo = data?.user ? usuarioDe({ user: data.user }) : null
          setUsuario((u) => (u ? (nuevo ?? { ...u, nombre: limpio || null }) : u))
          return null
        }
      : undefined,
  }

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useSesion(): EstadoDeSesion {
  const s = useContext(Contexto)
  if (!s) throw new Error('useSesion needs ProveedorDeSesion above it')
  return s
}
