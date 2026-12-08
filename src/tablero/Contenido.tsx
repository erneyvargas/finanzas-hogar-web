import { useState } from 'react'
import { moverMes, type ResumenDelMes } from './calculo'
import { colorDe, dinero, nombreDelMes } from '../core/formato'
import { PorCategoria } from './PorCategoria'
import type { Presupuestos } from './presupuestos'
import { Ayuda } from '../core/ui/Ayuda'

/** `Oct`: a month's name, short. */
const mesCorto = (mes: string) => {
  const n = nombreDelMes(mes)
  return `${n[0].toUpperCase()}${n.slice(1, 3)}`
}

/** `$11,7 M`, `$850 mil`: a bar's total, where a full amount does not fit. */
function cifraCorta(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (n >= 1_000) return `$${Math.round(n / 1_000)} mil`
  return dinero(n)
}

/** Days before this one in a running month read as "Día N de M", not as a percentage. */
const DIAS_PARA_COMPARAR = 5

function diasDelMes(mes: string): number {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

export function Contenido({
  mes,
  r,
  disponible = null,
  alAnadir,
  presupuestos,
  alGuardarPresupuestos,
}: {
  mes: string
  r: ResumenDelMes
  presupuestos?: Presupuestos
  alGuardarPresupuestos?: (cambios: Record<string, number | null>) => Promise<void>
  /** The liquid balance today, only while the month runs. */
  disponible?: number | null
  alAnadir?: (categoriaId: string | null) => void
}) {
  const anterior =
    nombreDelMes(moverMes(mes, -1)) +
    (r.comparadoHasta === null ? '' : ` hasta el día ${r.comparadoHasta}`)
  const cambio = r.gastadoAnterior > 0 ? (r.gastado - r.gastadoAnterior) / r.gastadoAnterior : null
  // What is left: income minus expenses and debt payments (the user's words: «revisa
  // este dato ya que no me queda todo eso»; the cuotas and abonos were left out).
  const abonos = r.abonos ?? 0
  // And the net moved into savings: owned, not available (the user's words:
  // «se deben descontar los ahorros»).
  const ahorrado = r.ahorrado ?? 0
  const quedan = r.ingresos - r.gastado - abonos - ahorrado
  // Choosing a rubro in «Por rubro» narrows the table to it (the user's words:
  // «quiero quitar este y que al darle click me filtre»).
  const [rubrosElegidos, setRubrosElegidos] = useState<string[] | null>(null)
  const columnas = rubrosElegidos ? r.porRubro.filter((c) => rubrosElegidos.includes(c.id)) : r.porRubro
  const filasDeMatriz = rubrosElegidos
    ? r.matriz
        .map((f) => ({ ...f, total: columnas.reduce((s, c) => s + (f.porRubro[c.id] ?? 0), 0) }))
        .filter((f) => f.total > 0)
        .sort((a, b) => b.total - a.total)
    : r.matriz
  const maxCelda = Math.max(1, ...r.matriz.flatMap((f) => Object.values(f.porRubro)))

  return (
    <div className="rejilla">
      <section className="tarjeta" aria-labelledby="t-gastado">
        <h2 id="t-gastado">Gastado en {nombreDelMes(mes)}</h2>
        <p className="grande num">{dinero(r.gastado)}</p>
        <p className="nota">
          {r.comparadoHasta !== null && r.comparadoHasta < DIAS_PARA_COMPARAR ? (
            <>
              Día {r.comparadoHasta} de {diasDelMes(mes)} · {anterior}: {dinero(r.gastadoAnterior)}
            </>
          ) : cambio === null ? (
            <>Sin gastos en {anterior} para comparar</>
          ) : (
            <>
              <span className={cambio > 0 ? 'sube' : 'baja'}>
                {cambio > 0 ? '↑' : '↓'} {Math.abs(Math.round(cambio * 100))} %
              </span>{' '}
              contra {anterior} ({dinero(r.gastadoAnterior)})
            </>
          )}
        </p>
              {r.gastado > 0 && (
          <dl className="desglose-ingresos num">
            <div>
              <dt>Promedio por día</dt>
              <dd>{dinero(r.promedioDiario ?? 0)}</dd>
            </div>
            {r.diaMasCaro && (
              <div>
                <dt>Día más caro</dt>
                <dd>
                  {r.diaMasCaro.dia} {mesCorto(mes).toLowerCase()} · {dinero(r.diaMasCaro.monto)}
                </dd>
              </div>
            )}
            <div>
              <dt>Movimientos</dt>
              <dd>{r.cuantosGastos ?? 0}</dd>
            </div>
          </dl>
        )}
</section>

      {/* Where «Por persona» was: it repeated the «Por rubro» card (the user's words:
          «este ya sobra ya que es lo mismo que dice en la grafica de abajo», then
          «Últimos seis meses dejalo donde quitamos Por persona»). */}
      <section className="tarjeta" aria-labelledby="t-meses">
        <h2 id="t-meses">Últimos seis meses</h2>
        <Tendencia r={r} />
      </section>

      <section className="tarjeta tarjeta-ingresos" aria-labelledby="t-ingresos">
        <h2 id="t-ingresos">Ingresos del mes</h2>
        {disponible != null ? (
          <>
            <p className="nota">Disponible hoy</p>
            <p className="grande num">{disponible < 0 ? `−${dinero(-disponible)}` : dinero(disponible)}</p>
            <p className="nota">Lo que hay hoy en efectivo, débito y billeteras.</p>
          </>
        ) : (
          <p className="grande num">{dinero(r.ingresos)}</p>
        )}
        {/* The month's sum, once: what came in, what left, what is left. */}
        <dl className="desglose-ingresos num">
          {disponible != null && (
            <div>
              <dt>Entró este mes</dt>
              <dd>{dinero(r.ingresos)}</dd>
            </div>
          )}
          <div>
            <dt>Gastos</dt>
            <dd>{dinero(r.gastado)}</dd>
          </div>
          {abonos > 0 && (
            <div>
              <dt>Abonos a deudas</dt>
              <dd>{dinero(abonos)}</dd>
            </div>
          )}
          {ahorrado !== 0 && (
            <div>
              <dt>Ahorros</dt>
              <dd>{ahorrado < 0 ? `−${dinero(-ahorrado)}` : dinero(ahorrado)}</dd>
            </div>
          )}
          <div className={`queda ${quedan < 0 ? 'falta' : ''}`}>
            <dt>{quedan >= 0 ? 'Te queda' : 'Gastaste de más'}</dt>
            <dd>{dinero(Math.abs(quedan))}</dd>
          </div>
        </dl>
      </section>

      <PorCategoria
        mes={mes}
        categorias={r.porRubroDelMes}
        comparadoHasta={r.comparadoHasta}
        alAnadir={alAnadir}
        alElegirGrupo={setRubrosElegidos}
        presupuestos={presupuestos}
        alGuardarPresupuestos={alGuardarPresupuestos}
      />

      <section className="tarjeta completa" aria-labelledby="t-matriz">
        <h2 id="t-matriz">Categorías por rubro</h2>
        {r.matriz.length === 0 ? (
          <p className="nota">Sin gastos este mes.</p>
        ) : (
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Categoría</th>
                  {columnas.map((c) => (
                    <th key={c.id}>{c.nombre}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {filasDeMatriz.map((f) => (
                  <tr key={f.categoria}>
                    <td>{f.categoria}</td>
                    {columnas.map((c) => {
                      const v = f.porRubro[c.id] ?? 0
                      const fuerza = v ? Math.round(12 + (55 * v) / maxCelda) : 0
                      return (
                        <td key={c.id}>
                          {v ? (
                            <span
                              className="celda num"
                              style={{ '--c': colorDe(c.color), '--f': fuerza } as React.CSSProperties}
                            >
                              {dinero(v)}
                            </span>
                          ) : (
                            <span className="apagado">·</span>
                          )}
                        </td>
                      )
                    })}
                    <td className="num">
                      <b>{dinero(f.total)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>


    </div>
  )
}

/** A step of 1, 2 or 5 times a power of ten that leaves about 4 lines. */
function paso(max: number) {
  const bruto = max / 4
  const p = 10 ** Math.floor(Math.log10(bruto || 1))
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= bruto) ?? p * 10
}

function Tendencia({ r }: { r: ResumenDelMes }) {
  // Months before the first expense say nothing: they go, and a line says where the data starts.
  const primero = r.meses.findIndex((m) => m.total > 0)
  const meses = primero <= 0 ? r.meses : r.meses.slice(primero)
  const W = 320
  const H = 220
  const pad = { l: 44, r: 6, t: 22, b: 24 }
  const maxTotal = Math.max(1, ...meses.map((m) => m.total))
  const s = paso(maxTotal)
  const tope = Math.ceil(maxTotal / s) * s
  const alto = H - pad.t - pad.b
  const ancho = (W - pad.l - pad.r) / Math.max(meses.length, 4)
  const desde = pad.l + (W - pad.l - pad.r - ancho * meses.length) / 2
  const y = (v: number) => H - pad.b - (v / tope) * alto
  const color = new Map(r.porRubro.map((c) => [c.id, c.color]))
  const rubroDe = (id: string) => r.rubros?.[id] ?? { nombre: r.porRubro.find((c) => c.id === id)?.nombre ?? 'Sin rubro', color: color.get(id) ?? null }
  const lineas = Array.from({ length: Math.round(tope / s) + 1 }, (_, i) => i * s)
  const corto = (v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : `${v}`)

  const enLeyenda = [...new Set(meses.flatMap((m) => Object.keys(m.porRubro)))]
    .map((id) => ({ id, ...rubroDe(id), total: meses.reduce((t, m) => t + (m.porRubro[id] ?? 0), 0) }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total)

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gasto de los últimos seis meses por rubro">
      {lineas.map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--regla)" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
            {corto(v)}
          </text>
        </g>
      ))}
      {meses.map((m, i) => {
        const x = desde + i * ancho + ancho * 0.18
        let base = H - pad.b
        const ultimo = i === meses.length - 1
        return (
          // Only the month on screen is kept clear of the floating «+»: the rest of the chart may sit under it.
          <g key={m.mes} data-sin-flotante={ultimo ? '' : undefined}>
            {Object.entries(m.porRubro).map(([id, v]) => {
              const h = (v / tope) * alto
              base -= h
              return (
                <Ayuda key={id} texto={`${rubroDe(id).nombre} · ${mesCorto(m.mes)}: ${dinero(v)}`}>
                  <rect
                    x={x}
                    y={base}
                    width={ancho * 0.64}
                    height={h}
                    fill={colorDe(rubroDe(id).color)}
                    opacity={ultimo ? 1 : 0.55}
                  />
                </Ayuda>
              )
            })}
            {m.total > 0 && (
              <text className="total-de-barra" x={x + ancho * 0.32} y={y(m.total) - 5} textAnchor="middle" fontWeight={ultimo ? 700 : 500}>
                {cifraCorta(m.total)}
              </text>
            )}
            <text x={x + ancho * 0.32} y={H - pad.b + 16} textAnchor="middle" fontWeight={ultimo ? 700 : 400}>
              {mesCorto(m.mes)}
            </text>
          </g>
        )
      })}
    </svg>
    {primero > 0 && <p className="nota nota-tendencia">Tus datos empiezan en {nombreDelMes(meses[0].mes)}.</p>}
    {enLeyenda.length > 0 && (
      <ul className="leyenda-tendencia" aria-label="Rubros del gráfico">
        {enLeyenda.map((x) => (
          <li key={x.id}>
            <i style={{ background: colorDe(x.color) }} aria-hidden="true" />
            {x.nombre}
          </li>
        ))}
      </ul>
    )}
    </>
  )
}
