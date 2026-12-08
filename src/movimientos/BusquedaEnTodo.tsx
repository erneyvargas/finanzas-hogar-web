import { useState } from 'react'
import { dinero, MESES } from '../core/formato'
import { diaDe } from '../tablero/calculo'
import { plano } from './filtros'
import type { ConsultaEnTodo } from './fuente'
import { rutaDeCategoria, type DatosDeMovimientos, type FilaDeMovimiento } from './reglas'

/** The accounts and categories whose name (or path) holds the text: the server only sees their ids. */
export function consultaPara(texto: string, datos: DatosDeMovimientos): ConsultaEnTodo {
  const buscado = plano(texto.trim())
  return {
    texto: texto.trim(),
    cuentaIds: datos.cuentas.filter((c) => plano(c.nombre).includes(buscado)).map((c) => c.id),
    categoriaIds: datos.categorias
      .filter((c) => plano(rutaDeCategoria(c.id, datos.categorias).texto).includes(buscado))
      .map((c) => c.id),
  }
}

/** `12 oct 2025` */
function fechaLarga(fecha: string) {
  const [a, m, d] = diaDe(fecha).split('-').map(Number)
  return `${d} ${MESES[m - 1].slice(0, 3)} ${a}`
}

/**
 * Below the month's results, the same search in every month: on request, as
 * it asks the server. The month on screen is left out, it is already above.
 */
export function BusquedaEnTodo({
  texto,
  mes,
  datos,
  alBuscar,
  alElegir,
}: {
  texto: string
  mes: string
  datos: DatosDeMovimientos
  alBuscar: (consulta: ConsultaEnTodo) => Promise<FilaDeMovimiento[]>
  alElegir: (m: FilaDeMovimiento) => void
}) {
  const [estado, setEstado] = useState<'quieto' | 'buscando' | 'fallo' | FilaDeMovimiento[]>('quieto')

  async function buscar() {
    setEstado('buscando')
    try {
      const filas = await alBuscar(consultaPara(texto, datos))
      setEstado(filas.filter((f) => !diaDe(f.fecha).startsWith(mes)))
    } catch {
      setEstado('fallo')
    }
  }

  if (estado === 'quieto' || estado === 'buscando') {
    return (
      <button type="button" className="secundario buscar-en-todo" disabled={estado === 'buscando'} onClick={() => void buscar()}>
        {estado === 'buscando' ? 'Buscando…' : `Buscar «${texto}» en todos los meses`}
      </button>
    )
  }
  if (estado === 'fallo') {
    return (
      <p className="error buscar-en-todo">
        No se pudo buscar en los otros meses.{' '}
        <button type="button" className="enlace" onClick={() => void buscar()}>
          Reintentar
        </button>
      </p>
    )
  }
  const nombreDe = (m: FilaDeMovimiento) => {
    const hoja = rutaDeCategoria(m.categoriaId, datos.categorias).texto.split(' › ').filter((p) => p !== 'General').pop()
    return m.comercio?.trim() || m.nota?.trim() || hoja || 'Movimiento'
  }
  const cuenta = (id: string) => datos.cuentas.find((c) => c.id === id)?.nombre ?? 'Cuenta'
  return (
    <section className="en-otros-meses" aria-label="En otros meses">
      <h3>En otros meses</h3>
      {estado.length === 0 ? (
        <p className="nota">Nada más con «{texto}».</p>
      ) : (
        <ul>
          {estado.map((m) => (
            <li key={m.id}>
              <button type="button" className="fila" onClick={() => alElegir(m)}>
                <span className="fila-texto">
                  <span className="fila-arriba">
                    <b className="fila-titulo">{nombreDe(m)}</b>
                    <b className={`num ${m.tipo === 'expense' ? 'gasto' : 'ingreso'}`}>
                      {m.tipo === 'expense' ? '−' : '+'}
                      {dinero(m.monto)}
                    </b>
                  </span>
                  <span className="fila-abajo">
                    <span className="fila-detalle">
                      {fechaLarga(m.fecha)} · {cuenta(m.cuentaId)}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
