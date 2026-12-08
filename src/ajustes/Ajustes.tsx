import { useEffect, useRef, useState } from 'react'
import { useSesion } from '../auth/sesion'
import { aplicarTema, fotoReducida, guardarFoto, iniciales, temaGuardado, type Tema } from '../core/preferencias'

/** The round face of the account: the photo, or the initials on green. */
export function Avatar({ foto, nombre, correo, tam = 36 }: { foto: string | null; nombre: string | null; correo: string | null; tam?: number }) {
  return (
    <span className="avatar" style={{ width: tam, height: tam, fontSize: Math.round(tam * 0.4) }} aria-hidden="true">
      {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : iniciales(nombre, correo)}
    </span>
  )
}

const TEMAS: { id: Tema; nombre: string }[] = [
  { id: 'auto', nombre: 'Automático' },
  { id: 'claro', nombre: 'Claro' },
  { id: 'oscuro', nombre: 'Oscuro' },
]

/**
 * The person's own settings: name, photo and theme. The name goes to the
 * account; the photo and the theme stay on this device.
 */
export function Ajustes({
  fotoPropia,
  alCambiarFoto,
  alCerrar,
}: {
  /** The photo put on this device, over Google's. */
  fotoPropia: string | null
  alCambiarFoto: (foto: string | null) => void
  alCerrar: () => void
}) {
  const { usuario, guardarNombre, salir } = useSesion()
  const correo = usuario?.email ?? null
  const [tema, setTema] = useState<Tema>(temaGuardado)
  const [nombre, setNombre] = useState(usuario?.nombre ?? '')
  const [estadoNombre, setEstadoNombre] = useState<{ guardando?: boolean; error?: string; listo?: boolean }>({})
  const [errorFoto, setErrorFoto] = useState<string | null>(null)
  const archivo = useRef<HTMLInputElement>(null)
  const cerrar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])

  const elegirTema = (t: Tema) => {
    setTema(t)
    aplicarTema(t)
  }

  async function alElegirFoto(f: File | undefined) {
    if (!f) return
    setErrorFoto(null)
    if (!f.type.startsWith('image/')) return setErrorFoto('Elige una imagen (JPG, PNG o similar).')
    try {
      const foto = await fotoReducida(f)
      if (!guardarFoto(correo, foto)) return setErrorFoto('No hay espacio en este dispositivo para guardar la foto.')
      alCambiarFoto(foto)
    } catch {
      setErrorFoto('No se pudo leer esa imagen. Prueba con otra.')
    }
  }

  const quitarFoto = () => {
    guardarFoto(correo, null)
    alCambiarFoto(null)
  }

  async function alGuardarNombre(e: React.FormEvent) {
    e.preventDefault()
    if (!guardarNombre) return
    setEstadoNombre({ guardando: true })
    let error: string | null
    try {
      error = await guardarNombre(nombre)
    } catch {
      error = 'No se pudo guardar el nombre.'
    }
    setEstadoNombre(error ? { error } : { listo: true })
  }
  // Saved: the field shows the name the account now has (Google's, if it was cleared).
  const nombreDeLaCuenta = usuario?.nombre ?? ''
  useEffect(() => {
    if (estadoNombre.listo) setNombre(nombreDeLaCuenta)
  }, [estadoNombre.listo, nombreDeLaCuenta])

  const nombreCambio = nombre.trim() !== (usuario?.nombre ?? '')
  const foto = fotoPropia ?? usuario?.foto ?? null

  return (
    <aside className="panel panel-de-ajustes" role="dialog" aria-labelledby="t-ajustes">
      <div className="panel-cabeza">
        <h2 id="t-ajustes">Ajustes</h2>
        <button ref={cerrar} className="flecha" aria-label="Cerrar" onClick={alCerrar}>
          ✕
        </button>
      </div>

      <section className="ajustes-perfil" aria-label="Perfil">
        <Avatar foto={foto} nombre={usuario?.nombre ?? null} correo={correo} tam={88} />
        <div className="ajustes-foto">
          <button type="button" className="secundario" onClick={() => archivo.current?.click()}>
            {foto ? 'Cambiar foto' : 'Poner foto'}
          </button>
          {fotoPropia && (
            <button type="button" className="secundario" onClick={quitarFoto}>
              Quitar foto
            </button>
          )}
          <input
            ref={archivo}
            type="file"
            accept="image/*"
            hidden
            aria-label="Foto de perfil"
            onChange={(e) => {
              void alElegirFoto(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
        <p className="apagado nota-ajustes">La foto se guarda solo en este dispositivo.</p>
        {errorFoto && (
          <p role="alert" className="error">
            {errorFoto}
          </p>
        )}
      </section>

      <form className="campo" onSubmit={(e) => void alGuardarNombre(e)}>
        <label htmlFor="ajustes-nombre">Nombre</label>
        <div className="ajustes-nombre">
          <input
            id="ajustes-nombre"
            value={nombre}
            maxLength={60}
            autoComplete="name"
            placeholder="¿Cómo te llamamos?"
            disabled={!guardarNombre}
            onChange={(e) => {
              setNombre(e.target.value)
              setEstadoNombre({})
            }}
          />
          {guardarNombre && (
            <button type="submit" disabled={!nombreCambio || estadoNombre.guardando}>
              {estadoNombre.guardando ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </div>
        <p role="status" className={estadoNombre.error ? 'error' : 'apagado nota-ajustes'}>
          {estadoNombre.error ?? (estadoNombre.listo ? 'Nombre guardado.' : '')}
        </p>
      </form>

      <div className="campo">
        <span className="etiqueta-ajuste">Correo</span>
        <p className="ajustes-correo">{correo}</p>
      </div>

      <div className="campo campo-tema">
        <span className="etiqueta-ajuste" aria-hidden="true">Tema</span>
        <div className="segmentos" role="group" aria-label="Tema">
          {TEMAS.map((t) => (
            <button key={t.id} type="button" aria-pressed={tema === t.id} onClick={() => elegirTema(t.id)}>
              {t.nombre}
            </button>
          ))}
        </div>
        <p className="apagado nota-ajustes">
          {tema === 'auto' ? 'Sigue el modo claro u oscuro de tu celular o computador.' : 'Se aplica en este dispositivo.'}
        </p>
      </div>

      <div className="acciones pie">
        <button type="button" className="secundario salir-de-ajustes" onClick={() => void salir()}>
          Salir de la cuenta
        </button>
      </div>
    </aside>
  )
}
