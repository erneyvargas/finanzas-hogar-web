import { diasDelMes, huecoInicial } from '../core/ui/rejillaDelMes'

/*
 * Loading shapes built from the real components' own elements and classes
 * (cards, titles, rows, the calendar), inert and hidden from assistive
 * tech, with a bar (`T`) where each text goes. The real CSS lays them
 * out, so every breakpoint matches. Checked box by box against the real
 * screens at 412 and 1280px with the demo's `?esqueleto` mode.
 */

/**
 * The «Cuentas» tab: the real equation, note, order chips and ledger table
 * (groups of account rows), inert, so the phone's three-row equation and
 * two-line rows come from the same CSS as the real tab.
 */
export function EsqueletoDeCuentas() {
  const fila = (nombre: number, tipo: number, detalle: number, saldo: number, i: number) => (
    <tr key={i}>
      <td className="cuenta">
        <button type="button" className="nombre-de-cuenta" tabIndex={-1}>
          <span className="skeleton cara grande" />
          <span>
            <T w={nombre} />
          </span>
        </button>
      </td>
      <td className="tipo">
        <T w={tipo} />
      </td>
      <td className="det">{detalle > 0 && <T w={detalle} />}</td>
      <td className="saldo num">
        <T w={saldo} />
      </td>
    </tr>
  )
  const grupo = (nombre: number, total: number, filas: React.ReactNode[]) => (
    <tbody>
      <tr className="grupo">
        <th colSpan={3}>
          <T w={nombre} />
        </th>
        <td className="num">
          <T w={total} />
        </td>
      </tr>
      {filas}
    </tbody>
  )
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando cuentas…
      </p>
      <div className="cuentas" aria-hidden="true" inert>
        <section className="ecuacion num">
          <div>
            <span className="t">
              <T w={46} />
            </span>
            <strong>
              <T w={130} />
            </strong>
          </div>
          <span className="op">−</span>
          <div>
            <span className="t">
              <T w={42} />
            </span>
            <strong>
              <T w={134} />
            </strong>
          </div>
          <span className="op">=</span>
          <div className="total">
            <span className="t">
              <T w={110} />
            </span>
            <strong>
              <T w={177} />
            </strong>
          </div>
        </section>
        <p className="nota contexto-patrimonio">
          <T w={330} /> <T w={260} />
        </p>
        <div className="chips orden">
          {[65, 45, 24].map((w) => (
            <button key={w} type="button" className="chip" tabIndex={-1}>
              <T w={w} />
            </button>
          ))}
        </div>
        <div className="libro">
          <table>
            <thead>
              <tr>
                {[46, 30, 46, 36].map((w, i) => (
                  <th key={i}>
                    <T w={w} />
                  </th>
                ))}
              </tr>
            </thead>
            {grupo(80, 110, [fila(90, 60, 0, 80, 1), fila(50, 60, 0, 70, 2), fila(60, 60, 0, 70, 3)])}
            {grupo(64, 130, [fila(100, 50, 190, 90, 4), fila(60, 70, 240, 80, 5)])}
            {grupo(56, 80, [fila(76, 54, 0, 80, 6)])}
          </table>
        </div>
      </div>
    </div>
  )
}

/**
 * The «Por vencer» tab: the real summary card (title, total, the lines per
 * account, the period switch, the calendar of [hoy]'s month with today
 * marked, the legend and the week bars), «Por pagar» rows and, with
 * [conReglas], «Pagos recurrentes». Real elements, inert.
 */
export function EsqueletoPorVencer({ hoy, conReglas }: { hoy: string; conReglas: boolean }) {
  const mes = hoy.slice(0, 7)
  const dia = Number(hoy.slice(8))
  const semanas = Math.ceil((huecoInicial(mes) + diasDelMes(mes)) / 7)
  const alturas = [80, 30, 60, 20, 45, 10]
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando vencimientos…
      </p>
      <div className="por-vencer" aria-hidden="true" inert>
        <section className="tarjeta">
          <div className="pv-cab">
            <div>
              <h2 className="pv-sub">
                <T w={170} />
              </h2>
              <p className="pv-total num">
                <span className="cifra-dibujo">
                  <span className="sk-cifra-linea">
                    <T w={190} />
                  </span>
                </span>
              </p>
              {[240, 258, 230].map((w) => (
                <p key={w} className="pv-sub">
                  <T w={w} />
                </p>
              ))}
            </div>
            <div className="conmutador">
              <button type="button" tabIndex={-1}>
                <T w={59} />
              </button>
              <button type="button" tabIndex={-1}>
                <T w={37} />
              </button>
            </div>
          </div>
          <div className="calendario-circulos">
            <div className="cal-rejilla">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={`s${i}`} className="cal-dsem">
                  <T w={9} />
                </span>
              ))}
              {Array.from({ length: huecoInicial(mes) }, (_, i) => (
                <span key={`v${i}`} className="cal-dia vacio" />
              ))}
              {Array.from({ length: diasDelMes(mes) }, (_, i) => (
                <div key={i} className={`cal-dia${i + 1 === dia ? ' hoy' : i + 1 < dia ? ' pasado' : ''}`}>
                  <span className="cal-num">
                    <T w={i < 9 ? 6 : 12} />
                  </span>
                </div>
              ))}
            </div>
          </div>
          <ul className="cal-leyenda">
            {[52, 42, 140, 120, 40].map((w, i) => (
              <li key={i}>
                <i className="skeleton" />
                <span>
                  <T w={w} />
                </span>
              </li>
            ))}
          </ul>
          <div className="cal-semanas-caja">
            <div className="cal-semanas" style={{ gridTemplateColumns: `repeat(${semanas}, minmax(0, 1fr))` }}>
              {Array.from({ length: semanas }, (_, i) => (
                <span key={i} className="skeleton" style={{ height: `${alturas[i]}%` }} />
              ))}
            </div>
            <div className="cal-semanas-rotulos num" style={{ gridTemplateColumns: `repeat(${semanas}, minmax(0, 1fr))` }}>
              {Array.from({ length: semanas }, (_, i) => (
                <span key={i}>
                  <b>
                    <T w={40} />
                  </b>
                  <em className="sk-linea">
                    <T w={28} />
                  </em>
                </span>
              ))}
            </div>
            <p className="cal-semanas-pie">
              <T w={200} />
            </p>
          </div>
        </section>

        <section className="tarjeta">
          <h2>
            <T w={64} />
          </h2>
          <ul className="lista-v">
            {[90, 70, 110, 60, 84].map((w, i) => (
              <li key={i}>
                <span className="skeleton punto" />
                <span className="n">
                  <span className="nombre">
                    <T w={w} />
                  </span>
                </span>
                <span className="m num">
                  <T w={80} />
                </span>
                <span className="meta">
                  <span>
                    <T w={180} />
                  </span>
                  <span className="skeleton sk-pagar" />
                </span>
              </li>
            ))}
          </ul>
        </section>

        {conReglas && (
          <section className="tarjeta">
            <div className="pv-reglas-cab">
              <h2>
                <T w={130} />
              </h2>
              <span className="skeleton sk-boton sk-nueva-regla" />
            </div>
            <p className="nota aviso-reglas">
              <T w={140} />
            </p>
            <ul className="lista-reglas">
              {[70, 40, 64, 90, 56].map((w, i) => (
                <li key={i}>
                  <button type="button" className="fila-regla" tabIndex={-1}>
                    <b>
                      <T w={w} />
                    </b>
                    <span className="num">
                      <T w={80} />
                    </span>
                    <small>
                      <T w={110} />
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

/**
 * The account panel's movements while they load: rows of the `.movs-de-cuenta`
 * list itself (day, description, amount and the balance after it), so
 * nothing moves when they come.
 */
export function EsqueletoDeMovimientosDeCuenta({ mes }: { mes: string }) {
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando movimientos de {mes}…
      </p>
      <ul className="movs-de-cuenta" aria-hidden="true">
        {['60%', '80%', '45%', '70%'].map((w, i) => (
          <li key={i}>
            <span className="dia-de-mov num">
              <T w={12} />
            </span>
            <span className="que">
              <T w={w} />
            </span>
            <span className="cifras-de-mov">
              <span className="num">
                <T w={64} />
              </span>
              <small className="saldo-tras num">
                <T w={84} />
              </small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The app shell while the session is checked: the real top bar (brand,
 * month selector, the account's face and name, «Salir»; on a phone the
 * month alone with the face in the corner), inert.
 */
export function EsqueletoDeInicio() {
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando…
      </p>
      <header className="barra" aria-hidden="true" inert>
        <span className="marca-texto">Finanzas del hogar</span>
        <nav className="selector-mes">
          <button type="button" className="flecha" tabIndex={-1}>
            ‹
          </button>
          <span className="mes-visible">
            <span>
              <T w={110} />
            </span>
          </span>
          <button type="button" className="flecha" disabled tabIndex={-1}>
            ›
          </button>
        </nav>
        <button type="button" className="perfil-boton correo" tabIndex={-1}>
          <span className="skeleton avatar" style={{ width: 32, height: 32 }} />
          <span className="perfil-nombre">
            <T w={112} />
          </span>
        </button>
        <button type="button" className="secundario salir" tabIndex={-1}>
          <T w={22} />
        </button>
        <div className="menu-de-la-barra">
          <button type="button" className="mas-opciones" tabIndex={-1}>
            <span className="skeleton avatar" style={{ width: 32, height: 32 }} />
          </button>
        </div>
      </header>
    </div>
  )
}

/**
 * The «Deudas» tab: the real cards (the debt-free month, the extra with
 * its slider and exact field, the strategy switch), the timeline, the
 * line about this month and «Ver mes a mes». Real elements, inert.
 */
export function EsqueletoDelPlan() {
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando el plan de deudas…
      </p>
      <div className="plan-deudas" aria-hidden="true" inert>
        <div className="pd-tarjetas">
          <section className="tarjeta pd-fin">
            <h2>
              <T w={90} />
            </h2>
            <p className="grande">
              <span className="cifra-dibujo">
                <span className="sk-cifra-linea">
                  <T w={130} />
                </span>
              </span>
            </p>
            <p className="nota num">
              <T w={150} />
            </p>
          </section>
          <section className="tarjeta pd-extra">
            <h2>
              <T w={130} />
            </h2>
            <div className="pd-deslizador-fila">
              <span className="skeleton sk-deslizador" />
              <b className="num pd-monto">
                <T w={70} />
              </b>
            </div>
            <div className="pd-exacto">
              <span className="skeleton pd-campo-caja sk-campo-caja" />
              <span className="skeleton sk-calculado" />
            </div>
            <p className="nota">
              <T w={260} />
            </p>
          </section>
          <section className="tarjeta pd-estrategia">
            <h2>
              <T w={66} />
            </h2>
            <span className="skeleton sk-pd-conmutador" />
            <p className="nota">
              <T w={120} />
            </p>
            <p className="pd-diferencia">
              <T w={300} /> <T w={120} />
            </p>
          </section>
        </div>
        <section className="tarjeta pd-linea">
          <h2>
            <T w={170} />
          </h2>
          <ul className="pd-barras">
            {[190, 140, 160].map((w, i) => (
              <li key={i} className="pd-barra">
                <span className="pd-nombre">
                  <T w={w} />
                </span>
                <span className="pd-pista">
                  <i className="skeleton" style={{ width: `${[20, 70, 100][i]}%` }} />
                </span>
                <span className="num pd-fin-mes">
                  <T w={56} />
                </span>
              </li>
            ))}
          </ul>
          <div className="pd-eje">
            <span />
            <div className="pd-eje-anos">
              <span style={{ left: 0, transform: 'none' }}>
                <T w={30} />
              </span>
            </div>
            <span />
          </div>
        </section>
        <p className="pd-accion">
          <T w="min(100%, 400px)" /> <T w="min(100%, 350px)" /> <T w="min(100%, 200px)" />
        </p>
        <section className="pd-mes-a-mes">
          <button type="button" className="secundario pd-ver" tabIndex={-1}>
            <T w={74} />
          </button>
        </section>
      </div>
    </div>
  )
}

/**
 * A word-shaped bar inside a real text element (h2, p.grande, dt…): that
 * element's own font and line height give the line its height, so the
 * shape stands exactly where the text will.
 */
export function T({ w }: { w: string | number }) {
  return <span className="skeleton sk-t" style={{ width: w }} />
}

/** A `dl.desglose-ingresos` of [filas] label–amount rows. */
function Desglose({ filas, conQueda = false }: { filas: [string, number][]; conQueda?: boolean }) {
  return (
    <dl className="desglose-ingresos num">
      {filas.map(([dt, dd], i) => (
        <div key={i} className={conQueda && i === filas.length - 1 ? 'queda' : undefined}>
          <dt>
            <T w={dt} />
          </dt>
          <dd>
            <T w={dd} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * «Resumen» while the month loads: the same cards with the same classes as
 * Contenido (Gastado, the six-month chart, Ingresos, Por rubro and the
 * category table), so the grid and the phone order (Ingresos first) apply
 * to it unchanged.
 */
export function EsqueletoDeResumen() {
  return (
    <div className="rejilla" aria-hidden="true">
      <section className="tarjeta">
        <h2>
          <T w="55%" />
        </h2>
        <p className="grande num">
          <T w="62%" />
        </p>
        <p className="nota">
          <T w="88%" />
        </p>
        <Desglose filas={[['38%', 70], ['32%', 110], ['34%', 24]]} />
      </section>

      <section className="tarjeta">
        <h2>
          <T w="50%" />
        </h2>
        <span className="skeleton sk-grafico" />
        <ul className="leyenda-tendencia">
          {[30, 38, 22, 54, 30].map((w, i) => (
            <li key={i}>
              <i className="skeleton" />
              <span>
                <T w={w} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="tarjeta tarjeta-ingresos">
        <h2>
          <T w="45%" />
        </h2>
        <p className="nota">
          <T w="30%" />
        </p>
        <p className="grande num">
          <T w="62%" />
        </p>
        <p className="nota">
          <T w="80%" />
        </p>
        <Desglose filas={[['35%', 90], ['22%', 90], ['28%', 90]]} conQueda />
      </section>

      <section className="tarjeta completa por-categoria">
        <div className="pc-cabeza">
          <h2>
            <T w={70} />
          </h2>
          <span className="skeleton sk-boton" style={{ width: 110 }} />
          <span className="skeleton sk-boton" style={{ width: 132 }} />
        </div>
        <div className="pc-cuerpo">
          <div className="anillo">
            <span className="sk-anillo" />
          </div>
          <ul className="pc-cats">
            {['40%', '45%', '30%', '35%', '50%'].map((w, i) => (
              <li key={i}>
                <span className="sk-pc-cat">
                  <span className="pc-cat-nom">
                    <T w={w} />
                  </span>
                  <span className="skeleton sk-pildora" />
                  <b className="pc-cat-monto num">
                    <T w={96} />
                  </b>
                  <span className="pc-cat-cambio">
                    <T w="38%" />
                  </span>
                  <span className="skeleton pc-barra" />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="tarjeta completa">
        <h2>
          <T w={150} />
        </h2>
        <div className="tabla-envoltura">
          <table>
            <thead>
              <tr>
                {[0, 1, 2, 3, 4].map((i) => (
                  <th key={i}>
                    <T w={i === 0 ? 70 : 52} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[80, 95, 70, 50, 105, 75].map((w, i) => (
                <tr key={i}>
                  <td>
                    <T w={w} />
                  </td>
                  {[0, 1, 2].map((c) => (
                    <td key={c}>{c === i % 3 ? <span className="skeleton sk-celda" /> : <span className="apagado">·</span>}</td>
                  ))}
                  <td>
                    <T w={72} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

/** One movement row: the rubro's face, title and amount, then dot, account and detail. */
function FilaDeMovimiento({ titulo, detalle }: { titulo: number; detalle: string }) {
  return (
    <li className="con-menu">
      <span className="fila sk-fila">
        <span className="skeleton cara-de-rubro" />
        <span className="fila-texto">
          <span className="fila-arriba">
            <b className="fila-titulo">
              <T w={titulo} />
            </b>
            <b className="num">
              <T w={78} />
            </b>
          </span>
          <span className="fila-abajo">
            <span className="skeleton punto" />
            <span className="skeleton cara" />
            <span className="fila-detalle">
              <T w={detalle} />
            </span>
          </span>
        </span>
      </span>
      <span className="sk-mas-acciones" />
    </li>
  )
}

/**
 * «Movimientos» while the month loads: the same card, with the days and
 * rubros column (folded away on a phone, as the real one), the search with
 * «Filtros», the type segments, the count with the order button, and day
 * groups of rows. Real elements and classes, inert, so every breakpoint
 * lays it out as it will the list.
 */
export function EsqueletoDeMovimientos({ mes }: { mes: string }) {
  const grupos: [number, [number, string][]][] = [
    [110, [[96, '62%']]],
    [96, [[118, '70%'], [70, '55%'], [64, '60%']]],
    [104, [[70, '66%'], [80, '52%']]],
  ]
  return (
    <section className="tarjeta movimientos" aria-hidden="true" inert>
      <h2>
        <T w={160} />
      </h2>
      <div className="lista-con-filtros">
        <aside className="filtros-del-mes">
          <div className="titulo-filtro">
            <span>
              <T w={34} />
            </span>
          </div>
          <div className="calendario">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={`s${i}`} className="dia-semana">
                <T w={8} />
              </span>
            ))}
            {Array.from({ length: huecoInicial(mes) }, (_, i) => (
              <span key={`h${i}`} />
            ))}
            {Array.from({ length: diasDelMes(mes) }, (_, i) => (
              <button key={i} type="button" className="dia-del-mes" tabIndex={-1}>
                <T w={i < 9 ? 7 : 14} />
              </button>
            ))}
          </div>
          <p className="leyenda-calendario">
            {[70, 52, 46].map((w) => (
              <span key={w}>
                <i className="skeleton" />
                <T w={w - 17} />
              </span>
            ))}
          </p>
          <div className="titulo-filtro">
            <span>
              <T w={130} />
            </span>
          </div>
          <span className="skeleton buscar-rubro sk-campo" />
          <div className="rubros">
            {['45%', '50%', '58%', '36%', '30%'].map((w, i) => (
              <div key={i} className="rubro">
                <div className="rubro-cabeza">
                  <button type="button" className="casilla de-rubro" tabIndex={-1}>
                    <span className="skeleton caja" />
                    <span className="skeleton punto" />
                    <span className="casilla-nombre" style={{ flex: 1 }}>
                      <T w={w} />
                    </span>
                    <span className="num casilla-total">
                      <T w={62} />
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>
        <div className="lista-filtrada">
          <div className="filtros">
            <div className="buscar-y-filtrar">
              <span className="skeleton sk-campo sk-buscar" />
              <span className="skeleton sk-campo abrir-filtros sk-abrir-filtros" />
            </div>
            <span className="skeleton segmentos sk-segmentos" />
          </div>
          <div className="resumen-y-orden">
            <p className="nota resumen">
              <T w={210} />
            </p>
            <span className="skeleton sk-orden" />
          </div>
          {grupos.map(([dia, filas], g) => (
            <div key={g} className="dia">
              <h3>
                <span>
                  <T w={dia} />
                </span>
                <span>
                  <T w={64} />
                </span>
              </h3>
              <ul>
                {filas.map(([titulo, detalle], i) => (
                  <FilaDeMovimiento key={i} titulo={titulo} detalle={detalle} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
