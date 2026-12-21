import { useState } from 'react'
import { dinero, MESES } from '../core/formato'
import { diaDe } from '../tablero/calculo'
import { consultaPara } from './filtros'
import { LIMITE_DE_BUSQUEDA, type ConsultaEnTodo } from './fuente'
import { gastoNeto, rutaDeCategoria, tituloDeDevolucion, type DatosDeMovimientos, type FilaDeMovimiento } from './reglas'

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
  alBuscar: (consulta: ConsultaEnTodo, desde?: number) => Promise<FilaDeMovimiento[]>
  alElegir: (m: FilaDeMovimiento) => void
}) {
  const [estado, setEstado] = useState<'quieto' | 'buscando' | 'fallo' | FilaDeMovimiento[]>('quieto')
  /** How many the server gave so far (the month on screen included), and whether a full page came. */
  const [leidos, setLeidos] = useState(0)
  const [hayMas, setHayMas] = useState(false)
  const [masEstado, setMasEstado] = useState<'quieto' | 'buscando' | 'fallo'>('quieto')

  async function buscar() {
    setEstado('buscando')
    try {
      const filas = await alBuscar(consultaPara(texto, datos))
      setLeidos(filas.length)
      setHayMas(filas.length >= LIMITE_DE_BUSQUEDA)
      setEstado(filas.filter((f) => !diaDe(f.fecha).startsWith(mes)))
    } catch {
      setEstado('fallo')
    }
  }

  async function verMas() {
    if (!Array.isArray(estado)) return
    setMasEstado('buscando')
    try {
      const filas = await alBuscar(consultaPara(texto, datos), leidos)
      const vistos = new Set(estado.map((f) => f.id))
      setLeidos(leidos + filas.length)
      setHayMas(filas.length >= LIMITE_DE_BUSQUEDA)
      setEstado([...estado, ...filas.filter((f) => !diaDe(f.fecha).startsWith(mes) && !vistos.has(f.id))])
      setMasEstado('quieto')
    } catch {
      setMasEstado('fallo')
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
    const devolucion = tituloDeDevolucion(m, datos.categorias)
    if (devolucion) return devolucion
    const hoja = rutaDeCategoria(m.categoriaId, datos.categorias).texto.split(' › ').filter((p) => p !== 'General').pop()
    return m.comercio?.trim() || m.nota?.trim() || hoja || 'Movimiento'
  }
  const cuenta = (id: string) => datos.cuentas.find((c) => c.id === id)?.nombre ?? 'Cuenta'
  // A refund lowers what was spent.
  const gastado = estado.reduce((s, m) => s + gastoNeto(m), 0)
  return (
    <section className="en-otros-meses" aria-label="En otros meses">
      <h3>En otros meses</h3>
      {estado.length > 0 && (
        <p className="nota resumen-de-busqueda">
          {estado.length} {estado.length === 1 ? 'movimiento' : 'movimientos'}
          {gastado > 0 && <> · gastos {dinero(gastado)}</>}
          {hayMas && ' · hay más, más antiguos'}
        </p>
      )}
      {estado.length === 0 ? (
        !hayMas && <p className="nota">Nada más con «{texto}».</p>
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
      {hayMas && (
        <button type="button" className="secundario ver-mas" disabled={masEstado === 'buscando'} onClick={() => void verMas()}>
          {masEstado === 'buscando' ? 'Buscando…' : masEstado === 'fallo' ? 'No se pudo. Reintentar' : 'Ver más antiguos'}
        </button>
      )}
    </section>
  )
}
