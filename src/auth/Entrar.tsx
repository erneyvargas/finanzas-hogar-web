import { useState, type FormEvent } from 'react'
import { useSesion } from './contexto'

/** Sign in with the same email and password as the phone app. */
export function Entrar() {
  const { entrar, entrarConGoogle } = useSesion()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [entrando, setEntrando] = useState(false)
  const [conGoogle, setConGoogle] = useState(false)
  const [verClave, setVerClave] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEntrando(true)
    setError(null)
    const fallo = await entrar(correo, clave)
    setEntrando(false)
    if (fallo) setError(fallo)
  }

  return (
    <main className="entrar">
      <form className="tarjeta-entrar" onSubmit={enviar}>
        <img className="logo-entrar" src={`${import.meta.env.BASE_URL}icono.svg`} alt="" width="56" height="56" />
        <h1>Finanzas del hogar</h1>
        <p className="apagado">Entra con la misma cuenta de la app del teléfono.</p>

        <button
          type="button"
          className="google"
          disabled={entrando || conGoogle}
          onClick={async () => {
            setError(null)
            setConGoogle(true)
            const fallo = await entrarConGoogle()
            // On success the page leaves for Google; only a failure comes back here.
            if (fallo) {
              setError(fallo)
              setConGoogle(false)
            }
          }}
        >
          <LogoDeGoogle />
          {conGoogle ? 'Abriendo Google…' : 'Entrar con Google'}
        </button>
        <p className="separador apagado" role="separator">
          <span>o con tu correo</span>
        </p>

        <label htmlFor="correo">Correo</label>
        <input
          id="correo"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="tu@correo.com"
          required
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
        />

        <label htmlFor="clave">Contraseña</label>
        <div className="campo-clave">
          <input
            id="clave"
            type={verClave ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
          <button
            type="button"
            className="ver-clave"
            aria-label={`${verClave ? 'Ocultar' : 'Mostrar'} contraseña`}
            onClick={() => setVerClave(!verClave)}
          >
            {verClave ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>

        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}

        <button type="submit" className="entrar-boton" disabled={entrando || conGoogle}>
          {entrando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}

/** Google's «G», in its own colors, as its sign-in guidelines ask. */
function LogoDeGoogle() {
  return (
    <svg className="logo-google" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}
