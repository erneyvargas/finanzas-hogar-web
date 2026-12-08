import { useCallback, useEffect, useRef, useState } from 'react'
import type { FuenteDeMovimientos } from './fuente'
import { enviarPendientes, guardarIgual, leerPendientes, quitarPendiente } from './pendientes'

/**
 * Movements registered without network, waiting on this device: a notice
 * over the page while any wait. They go by themselves when the network is
 * back, the app comes back to view, or every half minute; one the server
 * refuses waits for the person (Guardar igual, Descartar).
 */
export function AvisoDePendientes({
  correo,
  ejecutar,
  alEnviar,
}: {
  correo: string | null
  ejecutar?: FuenteDeMovimientos['ejecutar']
  /** Some were stored: the page reloads. */
  alEnviar: () => void
}) {
  const alEnviarRef = useRef(alEnviar)
  alEnviarRef.current = alEnviar
  const [pendientes, setPendientes] = useState(() => leerPendientes(correo))
  const [enviandoPendientes, setEnviandoPendientes] = useState(false)
  const enviar = useCallback(async () => {
    if (!ejecutar || leerPendientes(correo).every((p) => p.error)) return
    setEnviandoPendientes(true)
    try {
      if ((await enviarPendientes(correo, ejecutar)) > 0) alEnviarRef.current()
    } finally {
      setEnviandoPendientes(false)
    }
  }, [correo, ejecutar])
  useEffect(() => {
    const leer = () => setPendientes(leerPendientes(correo))
    leer()
    void enviar()
    const alVolver = () => void enviar()
    // Back online, back to the app, or every half minute while some wait.
    const visible = () => {
      if (document.visibilityState === 'visible') void enviar()
    }
    const cada = setInterval(() => {
      if (leerPendientes(correo).some((p) => !p.error)) void enviar()
    }, 30_000)
    window.addEventListener('pendientes', leer)
    window.addEventListener('storage', leer)
    window.addEventListener('online', alVolver)
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(cada)
      window.removeEventListener('pendientes', leer)
      window.removeEventListener('storage', leer)
      window.removeEventListener('online', alVolver)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [correo, enviar])

  if (pendientes.length === 0) return null
  return (
    <section className="pendientes" aria-label="Movimientos sin enviar">
      <div className="pendientes-cabeza">
        <span>
          <b>
            {pendientes.length} {pendientes.length === 1 ? 'movimiento sin enviar' : 'movimientos sin enviar'}
          </b>
          {pendientes.some((p) => !p.error) && <span className="apagado"> · se envían solos al volver la conexión</span>}
        </span>
        {pendientes.some((p) => !p.error) && (
          <button type="button" className="secundario" disabled={enviandoPendientes} onClick={() => void enviar()}>
            {enviandoPendientes ? 'Enviando…' : 'Enviar ahora'}
          </button>
        )}
      </div>
      <ul>
        {pendientes.map((p) => (
          <li key={p.id}>
            <span>{p.resumen}</span>
            {p.error && (
              <>
                <span className="error">{p.error}</span>
                <span className="pendiente-acciones">
                  {p.codigo === 'posible_duplicado' && (
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => {
                        guardarIgual(correo, p.id)
                        void enviar()
                      }}
                    >
                      Guardar igual
                    </button>
                  )}
                  <button type="button" className="secundario" onClick={() => quitarPendiente(correo, p.id)}>
                    Descartar
                  </button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
