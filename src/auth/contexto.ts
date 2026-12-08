import { createContext, useContext } from 'react'
import type { Usuario } from './sesion'

export interface EstadoDeSesion {
  /** `undefined` while the stored session is still being read. */
  usuario: Usuario | null | undefined
  entrar(correo: string, clave: string): Promise<string | null>
  /** Leaves for Google and comes back signed in; a message when it cannot start. */
  entrarConGoogle(): Promise<string | null>
  salir(): Promise<void>
  /** Saves the name shown in the app; a message when it cannot. Absent when the client cannot. */
  guardarNombre?(nombre: string): Promise<string | null>
}

export const Contexto = createContext<EstadoDeSesion | null>(null)

export function useSesion(): EstadoDeSesion {
  const s = useContext(Contexto)
  if (!s) throw new Error('useSesion needs ProveedorDeSesion above it')
  return s
}
