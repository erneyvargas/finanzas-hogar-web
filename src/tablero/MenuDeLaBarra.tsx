import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../ajustes/Ajustes'

/** Phone: the ⋯ of the top bar, with the account, «Desde factura» and Salir. */
export function MenuDeLaBarra({
  correo,
  nombre,
  foto,
  alAjustes,
  alDesdeFactura,
  alSalir,
}: {
  correo: string | null
  nombre: string | null
  foto: string | null
  alAjustes: () => void
  alDesdeFactura?: () => void
  alSalir: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false)
        raiz.current?.querySelector<HTMLElement>('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierto])
  return (
    <div className="menu-de-la-barra" ref={raiz}>
      <button type="button" className="mas-opciones" aria-label="Más opciones" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {/* The phone's corner shows who is in: the face opens this menu. */}
        <Avatar foto={foto} nombre={nombre} correo={correo} tam={32} />
      </button>
      {/* Only while open: closed, nothing in it repeats the wide screen's buttons. */}
      {abierto && (
        <div className="menu-de-la-barra-lista">
          <div className="menu-perfil">
            <Avatar foto={foto} nombre={nombre} correo={correo} tam={40} />
            <span>
              {nombre && <strong>{nombre}</strong>}
              {correo && <span className="apagado">{correo}</span>}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAbierto(false)
              alAjustes()
            }}
          >
            Ajustes
          </button>
          {alDesdeFactura && (
            <button
              type="button"
              onClick={() => {
                setAbierto(false)
                alDesdeFactura()
              }}
            >
              Registrar desde factura
            </button>
          )}
          <button type="button" className="salir-del-menu" onClick={alSalir}>
            Salir
          </button>
        </div>
      )}
    </div>
  )
}
