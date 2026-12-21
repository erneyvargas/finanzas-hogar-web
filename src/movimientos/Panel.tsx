import { useEffect, useMemo, useRef, useState } from 'react'
import { dinero, miles } from '../core/formato'
import { diaDe, idDelRubroDeAjuste } from '../tablero/calculo'
import { CampoConSugerencias } from './CampoConSugerencias'
import { opcionesDeCategoria, tituloDe, usosPorCategoria } from './categorias'
import { MESES } from '../core/formato'
import { CampoDeFecha } from './CampoDeFecha'
import { categoriasPorComercio, habitos, historialDeTextos, montoHabitual, normalizarNombre, sugerir, type Habito } from './historial'
import type { FuenteDeFacturas } from '../facturas/fuente'
import { problemaDelArchivo } from '../facturas/reglas'
import type { FuenteDeMovimientos } from './fuente'
import { esSinRed, type Pendiente } from './pendientes'
import type { Presupuestos } from '../tablero/presupuestos'
import { Cara } from './ListaDeMovimientos'
import { CampoDeCategoria } from './SelectorDeCategoria'
import { SelectorDeCuenta } from '../cuentas/SelectorDeCuenta'
import {
  ErrorDelServidor,
  MENSAJE_GENERICO,
  cambiosDe,
  cuentasPara,
  devueltoDe,
  fechaParaServidor,
  gastoNeto,
  leerMonto,
  masUsadas,
  problemaDeBorrado,
  problemaDeCorreccion,
  rutaDeCategoria,
  tituloDeDevolucion,
  type DatosDeMovimientos,
  type FilaDeMovimiento,
  type Llamada,
  type Tipo,
} from './reglas'

/** `14500` → `14.500` while typing; a decimal comma is left as typed. */
function agrupar(texto: string): string {
  if (texto.includes(',')) return texto
  const digitos = texto.replace(/\D/g, '')
  return digitos ? miles(Number(digitos)) : ''
}

/** `Guardar gasto · $14.500`, without the amount until there is one. */
function textoDeGuardar(tipo: Tipo, monto: number): string {
  const base = tipo === 'expense' ? 'Guardar gasto' : 'Guardar ingreso'
  return Number.isFinite(monto) && monto > 0 ? `${base} · ${dinero(monto)}` : base
}

const comoError = (e: unknown) =>
  e instanceof ErrorDelServidor ? e : new ErrorDelServidor(MENSAJE_GENERICO, null)

/** The original with the fields of [llamada] already applied by the server. */
function aplicar(m: FilaDeMovimiento, { funcion, params }: Llamada): FilaDeMovimiento {
  switch (funcion) {
    case 'cambiar_categoria':
      return { ...m, categoriaId: params.p_category_id as string }
    case 'cambiar_cuenta':
      return { ...m, cuentaId: params.p_account_id as string }
    case 'cambiar_monto':
      return { ...m, monto: params.p_amount as number }
    case 'cambiar_fecha':
      return { ...m, fecha: params.p_occurred_at as string }
    case 'cambiar_nota':
      return { ...m, nota: params.p_note as string | null }
    case 'cambiar_comercio':
      return { ...m, comercio: params.p_merchant_name as string | null }
    default:
      return m
  }
}

/**
 * The side panel (option A): registers a movement, or corrects
 * [original] when given. A registration from [copia] (Duplicar) starts
 * with that movement's fields and today as its date. Every write is a server function; its
 * rejections are shown here and the panel stays open. [alCerrar] says
 * whether something was saved, so the page reloads.
 */
export function Panel({
  datos,
  original,
  copia = null,
  categoriaInicial,
  busquedaInicial = '',
  montoInicial,
  cuentaInicial,
  comercioInicial,
  fuente,
  facturas,
  ahora,
  alCerrar,
  alDuplicar,
  alQuedarPendiente,
  mes,
  presupuestos,
}: {
  datos: DatosDeMovimientos
  original: FilaDeMovimiento | null
  /** The movement a new registration copies; ignored while correcting. */
  copia?: FilaDeMovimiento | null
  /** A new movement's category, already chosen. */
  categoriaInicial?: string
  /** A new movement's category search, already typed (the picker opens on it). */
  busquedaInicial?: string
  /** A new movement's amount, account and merchant, already filled (Pagar in Por vencer). */
  montoInicial?: number
  cuentaInicial?: string
  comercioInicial?: string
  fuente: FuenteDeMovimientos
  /** Where a new movement's receipt goes as evidence; without `vincular`, no receipt is offered. */
  facturas?: Pick<FuenteDeFacturas, 'subir' | 'vincular'>
  ahora: () => Date
  /** Whether something was saved; a registration also gives the new id. */
  /** [aviso]: what was saved, in words, for the confirmation shown once the panel is gone. */
  alCerrar: (guardado: boolean, idNuevo?: string, aviso?: string) => void
  /** Offers Duplicar while correcting; gets the movement as it now stands. */
  alDuplicar?: (m: FilaDeMovimiento) => void
  /**
   * Without network, a new movement is kept on the device to send later;
   * false when it could not be kept. Without it, no network is an error.
   */
  alQuedarPendiente?: (p: Pendiente) => boolean
  /** The month [datos] holds (`YYYY-MM`): a budget is only measured within it. */
  mes?: string
  /** The rubros' budgets for [mes]: a new expense says when it nears or passes one. */
  presupuestos?: Presupuestos
}) {
  const corrigiendo = original !== null
  // What fills the fields: the movement being corrected, or the one copied.
  const desde = original ?? copia
  const inicial = (t: Tipo) => {
    const ofrecidas = cuentasPara(t, datos.cuentas)
    return masUsadas(datos.movimientos, t, ofrecidas)[0] ?? ofrecidas[0]?.id ?? ''
  }

  const [base, setBase] = useState(original)
  // The server does not know refunds: a refund keeps its purchase's account
  // and category, and a refunded purchase keeps its own (problemaDeCorreccion).
  const devolucion = base ? tituloDeDevolucion(base, datos.categorias) : null
  const devuelto = base && !devolucion ? devueltoDe(base) : 0
  const fijas = !!devolucion || devuelto > 0
  const [tipo, setTipo] = useState<Tipo>(desde?.tipo ?? 'expense')
  const [montoTexto, setMontoTexto] = useState(
    desde ? miles(desde.monto) : montoInicial && montoInicial > 0 ? miles(montoInicial) : '',
  )
  const [categoriaId, setCategoriaId] = useState(desde?.categoriaId ?? categoriaInicial ?? '')
  const [cuentaId, setCuentaId] = useState(
    desde?.cuentaId ??
      (cuentaInicial && datos.cuentas.some((c) => c.id === cuentaInicial) ? cuentaInicial : inicial(desde?.tipo ?? 'expense')),
  )
  const [otra, setOtra] = useState(false)
  const [dia, setDia] = useState(original ? diaDe(original.fecha) : diaDe(ahora()))
  const [comercio, setComercio] = useState(desde?.comercio ?? comercioInicial ?? '')
  const [nota, setNota] = useState(desde?.nota ?? '')
  // Date, merchant, notes and receipt rarely change: folded under «Más
  // detalles», open from the start when the movement already brings them.
  const [detalles, setDetalles] = useState(() => corrigiendo || !!(desde?.comercio || desde?.nota || comercioInicial))
  /** The category the merchant put, while the person has not picked another. */
  const [categoriaPuesta, setCategoriaPuesta] = useState<string | null>(null)
  const [saldos, setSaldos] = useState<Record<string, number | null>>({})
  const [error, setError] = useState<ErrorDelServidor | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const [huboCambios, setHuboCambios] = useState(false)
  /**
   * The new movement's id, fixed when the panel opens: a retry after a
   * lost answer sends the same id, so the server cannot store it twice.
   */
  const [nuevoId] = useState(() => crypto.randomUUID())
  const yaIntento = useRef(false)
  /** The receipt attached as evidence, its fixed id, and how far its save got. */
  const [archivo, setArchivo] = useState<File | null>(null)
  const [reciboId] = useState(() => crypto.randomUUID())
  const subido = useRef<File | null>(null)
  const registrado = useRef(false)
  const ofreceFactura = !original && !!facturas?.vincular

  // A copied image (a screenshot, an image copied from a page) or a copied
  // file pasted anywhere in the panel with Ctrl+V becomes the receipt.
  const elegirRef = useRef<(f: File | undefined) => void>(() => {})
  useEffect(() => {
    if (!ofreceFactura) return
    const pegar = (e: ClipboardEvent) => {
      const archivos = Array.from(e.clipboardData?.files ?? [])
      const pegado = archivos.find((a) => a.type.startsWith('image/') || a.type === 'application/pdf')
      if (!pegado) return
      e.preventDefault()
      // The browser names every pasted screenshot «image.png».
      const nombre = /^image\.(png|jpe?g)$/i.test(pegado.name) ? `captura.${pegado.name.split('.').pop()}` : pegado.name
      elegirRef.current(nombre === pegado.name ? pegado : new File([pegado], nombre, { type: pegado.type }))
    }
    window.addEventListener('paste', pegar)
    return () => window.removeEventListener('paste', pegar)
  }, [ofreceFactura])

  function elegirArchivo(elegido: File | undefined) {
    if (!elegido) return
    const problema = problemaDelArchivo(elegido)
    if (problema) {
      setError(new ErrorDelServidor('Sube una foto JPG o PNG, o un PDF de hasta 10 MB.', 'local'))
      return
    }
    setError(null)
    setArchivo(elegido)
    setDetalles(true)
  }
  elegirRef.current = (f) => {
    if (!guardando && !registrado.current) elegirArchivo(f)
  }

  // Escape closes, like the ✕, but not while a save is on its way: its
  // answer (or its error) still belongs to this panel.
  // What was typed is not lost by a stray Escape, ✕ or back gesture: with
  // something written, the panel asks first.
  const firma = JSON.stringify([tipo, montoTexto, categoriaId, cuentaId, dia, comercio.trim(), nota.trim(), !!archivo])
  const [firmaInicial] = useState(firma)
  const escrito = leerMonto(montoTexto) > 0 || !!comercio.trim() || !!nota.trim() || !!archivo
  const sucio = firma !== firmaInicial && (corrigiendo || escrito) && !registrado.current
  const [descartando, setDescartando] = useState(false)
  /** Closes, or asks first; true when the panel is gone. */
  const cerrarRef = useRef<() => boolean>(() => false)
  cerrarRef.current = () => {
    if (guardando) return false
    if (descartando) {
      setDescartando(false)
      return false
    }
    if (sucio) {
      setDescartando(true)
      setBorrando(false)
      return false
    }
    alCerrar(huboCambios)
    return true
  }
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrarRef.current()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])

  // The phone's back gesture closes the panel (asking like ✕) instead of
  // leaving the page: the panel holds a history entry of its own while open.
  const [entrada] = useState(() => crypto.randomUUID())
  const vivo = useRef(false)
  useEffect(() => {
    vivo.current = true
    if (history.state?.panel !== entrada) history.pushState({ ...history.state, panel: entrada }, '')
    const atras = () => {
      if (history.state?.panel === entrada) return
      // Still open (it asked, or is saving): the entry comes back for the next gesture.
      if (!cerrarRef.current()) history.pushState({ ...history.state, panel: entrada }, '')
    }
    window.addEventListener('popstate', atras)
    return () => {
      vivo.current = false
      window.removeEventListener('popstate', atras)
      // Closed some other way: its entry goes too. Deferred, so a remount
      // of the same panel (React's development double run) keeps it.
      setTimeout(() => {
        if (!vivo.current && history.state?.panel === entrada) history.back()
      })
    }
  }, [entrada])

  // The focus moves into the panel when it opens, to the amount: the
  // value is typed at once (Enter saves). The dashboard gives the focus
  // back to its opener when the panel closes.
  const raiz = useRef<HTMLElement>(null)
  useEffect(() => {
    const r = raiz.current
    ;(r?.querySelector<HTMLElement>('.monto input:not(:disabled)') ?? r?.querySelector<HTMLElement>('input:not(:disabled), button'))?.focus()
  }, [])

  const ofrecidas = useMemo(() => {
    const deTipo = cuentasPara(tipo, datos.cuentas)
    // A correction keeps showing its account even if it no longer qualifies.
    const actual = datos.cuentas.find((c) => c.id === desde?.cuentaId)
    return actual && !deTipo.includes(actual) ? [...deTipo, actual] : deTipo
  }, [tipo, datos.cuentas, desde])
  const usadas = masUsadas(datos.movimientos, tipo, ofrecidas)
  const chips = usadas.filter((id) => id !== cuentaId).slice(0, 3)
  const cuenta = datos.cuentas.find((c) => c.id === cuentaId)

  const opcionesPara = (t: Tipo) => opcionesDeCategoria(t, datos.categorias, idDelRubroDeAjuste(datos.hogarId))
  const opciones = useMemo(
    () => opcionesDeCategoria(tipo, datos.categorias, idDelRubroDeAjuste(datos.hogarId)),
    [tipo, datos.categorias, datos.hogarId],
  )
  const usos = useMemo(
    () => usosPorCategoria(datos.historial ?? datos.movimientos, tipo),
    [datos.historial, datos.movimientos, tipo],
  )
  // A chosen category no longer offered (archived, being corrected) still shows its last two levels.
  const rutaDeRespaldo = categoriaId
    ? rutaDeCategoria(categoriaId, datos.categorias).texto.split(' › ').slice(-2).join(' › ')
    : null

  // What this household already registered of this kind: to suggest texts, a category, an amount.
  const usadosDelTipo = useMemo(
    () => (datos.historial ?? datos.movimientos).filter((m) => m.tipo === tipo),
    [datos.historial, datos.movimientos, tipo],
  )
  const historial = useMemo(() => historialDeTextos(usadosDelTipo), [usadosDelTipo])

  // «Carulla» was always Mercado: typing or picking it marks the category,
  // unless the person chose one already.
  const categoriaDelComercio = useMemo(() => categoriasPorComercio(usadosDelTipo), [usadosDelTipo])

  // «Uber · $12.000 from Nequi» registered again and again: one tap fills it,
  // on a panel opened empty and still untouched.
  const abiertoVacio = !desde && !montoInicial && !categoriaInicial && !comercioInicial && !cuentaInicial && !busquedaInicial
  const atajos = useMemo(
    () =>
      abiertoVacio
        ? habitos(usadosDelTipo)
            .filter((h) => opciones.some((o) => o.id === h.categoriaId) && ofrecidas.some((c) => c.id === h.cuentaId))
            .slice(0, 3)
        : [],
    [abiertoVacio, usadosDelTipo, opciones, ofrecidas],
  )
  const verAtajos = atajos.length > 0 && !montoTexto && !categoriaId && !comercio.trim()
  function repetir(h: Habito) {
    setMontoTexto(h.monto ? miles(h.monto) : '')
    setCategoriaId(h.categoriaId)
    setCategoriaPuesta(null)
    setCuentaId(h.cuentaId)
    setOtra(false)
    setComercio(h.comercio)
    // The amount next: to type it, or to check it.
    requestAnimationFrame(() => raiz.current?.querySelector<HTMLInputElement>('#p-valor')?.focus())
  }

  // With the merchant and no amount yet: the one it always had, offered.
  const montoSugerido =
    !corrigiendo && comercio.trim() && !(leerMonto(montoTexto) > 0) ? montoHabitual(usadosDelTipo, comercio) : null
  function cambiarComercio(texto: string) {
    setComercio(texto)
    if (categoriaId && categoriaId !== categoriaPuesta) return
    const clave = normalizarNombre(texto)
    const sugerida = clave ? categoriaDelComercio.get(clave) : undefined
    const ofrecida = sugerida && opciones.some((o) => o.id === sugerida) ? sugerida : null
    if (ofrecida) {
      setCategoriaId(ofrecida)
      setCategoriaPuesta(ofrecida)
    } else if (categoriaPuesta) {
      // The name no longer matches: the guess goes with it.
      setCategoriaId('')
      setCategoriaPuesta(null)
    }
  }
  const elegirCategoria = (id: string) => {
    setCategoriaId(id)
    setCategoriaPuesta(null)
  }
  const puesta = categoriaPuesta && categoriaPuesta === categoriaId ? opciones.find((o) => o.id === categoriaId) : undefined

  // What the folded details hold, in a few words.
  const hoy = diaDe(ahora())
  const resumenDeDetalles = [
    dia !== hoy && (() => {
      const [, m, d] = dia.split('-').map(Number)
      return `${d} ${MESES[m - 1].slice(0, 3)}`
    })(),
    comercio.trim(),
    nota.trim() && 'nota',
    archivo && 'factura',
  ].filter(Boolean).join(' · ')

  useEffect(() => {
    if (!cuentaId || cuentaId in saldos) return
    let vivo = true
    fuente
      .saldo(cuentaId)
      .catch(() => null)
      .then((s) => {
        if (vivo) setSaldos((prev) => ({ ...prev, [cuentaId]: s }))
      })
    return () => {
      vivo = false
    }
  }, [cuentaId, saldos, fuente])

  function cambiarTipo(t: Tipo) {
    if (t === tipo) return
    setTipo(t)
    if (!opcionesPara(t).some((o) => o.id === categoriaId)) setCategoriaId('')
    setCuentaId(inicial(t))
    setOtra(false)
    setError(null)
  }

  function validar(): number | null {
    const monto = leerMonto(montoTexto)
    let mensaje: string | null = null
    if (!Number.isFinite(monto) || monto <= 0) mensaje = 'Escribe un valor mayor que cero.'
    else if (!categoriaId) mensaje = 'Elige una categoría.'
    else if (!cuentaId) mensaje = tipo === 'expense' ? 'Elige de qué cuenta sale.' : 'Elige a qué cuenta entra.'
    else if (!dia) mensaje = 'Elige la fecha.'
    if (mensaje) {
      setError(new ErrorDelServidor(mensaje, 'local'))
      return null
    }
    return monto
  }

  /** «Gasto guardado: $15.000 en Mercado», the confirmation's words. */
  function avisoDe(monto: number, accion: string) {
    const o = opciones.find((x) => x.id === categoriaId)
    const que = tipo === 'expense' ? 'Gasto' : 'Ingreso'
    return `${que} ${accion}: ${dinero(monto)}${o ? ` en ${tituloDe(o)}` : ''}${conPresupuesto(monto)}`
  }

  /**
   * A new expense that takes its rubro to 80% of its budget or past it: said
   * with the confirmation, while there is still month to adjust.
   */
  function conPresupuesto(monto: number) {
    if (corrigiendo || tipo !== 'expense' || !mes || !dia.startsWith(mes)) return ''
    const porId = new Map(datos.categorias.map((c) => [c.id, c]))
    let rubro = porId.get(categoriaId)
    while (rubro && rubro.nivel !== 'rubro' && rubro.padreId) rubro = porId.get(rubro.padreId)
    if (!rubro || rubro.nivel !== 'rubro') return ''
    const tope = presupuestos?.[rubro.id]
    if (!tope) return ''
    const gastado =
      monto +
      datos.movimientos
        // A refund in the rubro this month gives back what it took.
        .filter((m) => m.rubroId === rubro.id && diaDe(m.fecha).startsWith(mes))
        .reduce((s, m) => s + gastoNeto(m), 0)
    if (gastado > tope) return ` · te pasaste ${dinero(gastado - tope)} del presupuesto de ${rubro.nombre}`
    const usado = Math.floor((gastado / tope) * 100)
    return usado >= 80 ? ` · llevas ${usado}% del presupuesto de ${rubro.nombre}` : ''
  }

  async function registrar(guardarIgual: boolean) {
    const monto = validar()
    if (monto === null) return
    setGuardando(true)
    setError(null)
    // The receipt goes up first: if it cannot, nothing is stored yet.
    if (archivo && facturas && subido.current !== archivo) {
      try {
        await facturas.subir(reciboId, archivo)
        subido.current = archivo
      } catch {
        setError(
          new ErrorDelServidor(
            !navigator.onLine && alQuedarPendiente
              ? 'Sin conexión no se puede subir la factura. Quítala para guardar el movimiento y adjúntala después.'
              : 'No se pudo subir la factura. Revisa la conexión e intenta de nuevo.',
            'local',
          ),
        )
        setGuardando(false)
        return
      }
    }
    if (!registrado.current) {
      const params = {
        p_household_id: datos.hogarId,
        p_account_id: cuentaId,
        p_kind: tipo,
        p_amount: monto,
        p_category_id: categoriaId,
        p_occurred_at: fechaParaServidor(dia, ahora()),
        p_note: nota.trim() || null,
        p_merchant_name: comercio.trim() || null,
        p_guardar_igual: guardarIgual,
        p_id: nuevoId,
      }
      try {
        await fuente.ejecutar('registrar_movimiento', params)
        registrado.current = true
      } catch (e) {
        const fallo = comoError(e)
        // No network: kept on this device, sent when it comes back (same id, never twice).
        if (esSinRed(fallo) && alQuedarPendiente && !archivo) {
          const o = opciones.find((x) => x.id === categoriaId)
          const resumen = `${tipo === 'expense' ? 'Gasto' : 'Ingreso'} de ${dinero(monto)}${o ? ` en ${tituloDe(o)}` : ''}`
          if (alQuedarPendiente({ id: nuevoId, params, resumen })) {
            registrado.current = true
            return
          }
        }
        // Only a retry after an unknown outcome (no answer, no rule) can meet
        // its own earlier save; a rule rejection stored nothing.
        if (fallo.codigo === 'ya_existe' && yaIntento.current) {
          registrado.current = true
        } else {
          if (fallo.codigo === null || fallo.codigo === 'sin_red') yaIntento.current = true
          setError(fallo)
          setGuardando(false)
          return
        }
      }
    }
    // The movement is stored; a failed link only retries the link.
    if (archivo && facturas?.vincular) {
      try {
        await facturas.vincular(nuevoId, reciboId)
      } catch {
        setError(
          new ErrorDelServidor('El movimiento quedó guardado, pero la factura no quedó pegada. Intenta de nuevo.', 'local'),
        )
        setHuboCambios(true)
        setGuardando(false)
        return
      }
    }
    alCerrar(true, nuevoId, avisoDe(monto, 'guardado'))
  }

  async function corregir() {
    const monto = validar()
    if (monto === null || !base) return
    const edicion = { monto, categoriaId, cuentaId, dia, nota, comercio }
    const problema = problemaDeCorreccion(base, edicion, datos.cuentas)
    if (problema) return setError(new ErrorDelServidor(problema, 'local'))
    const llamadas = cambiosDe(base, edicion)
    if (llamadas.length === 0) return alCerrar(huboCambios)
    setGuardando(true)
    setError(null)
    let hecho = base
    try {
      for (const l of llamadas) {
        await fuente.ejecutar(l.funcion, l.params)
        hecho = aplicar(hecho, l)
      }
      alCerrar(true, undefined, avisoDe(monto, 'corregido'))
    } catch (e) {
      // What the server already took stays; a retry sends only the rest.
      if (hecho !== base) {
        setBase(hecho)
        setHuboCambios(true)
      }
      setError(comoError(e))
      setGuardando(false)
    }
  }

  async function borrar() {
    if (!base) return
    const problema = problemaDeBorrado(base, datos.cuentas)
    if (problema) {
      setError(new ErrorDelServidor(problema, 'local'))
      setBorrando(false)
      return
    }
    setGuardando(true)
    setError(null)
    try {
      await fuente.ejecutar('borrar_movimiento', { p_id: base.id })
      alCerrar(true)
    } catch (e) {
      setError(comoError(e))
      setGuardando(false)
      setBorrando(false)
    }
  }

  const titulo = corrigiendo ? 'Corregir movimiento' : copia ? 'Duplicar movimiento' : 'Registrar movimiento'
  const saldo = cuentaId ? saldos[cuentaId] : undefined

  return (
    <aside ref={raiz} className="panel" role="dialog" aria-labelledby="t-panel">
      <div className="panel-cabeza">
        <h2 id="t-panel">{titulo}</h2>
        <button className="flecha" aria-label="Cerrar" onClick={() => cerrarRef.current()}>
          ✕
        </button>
      </div>

      <form
        className="panel-cuerpo"
        onSubmit={(e) => {
          e.preventDefault()
          void (corrigiendo ? corregir() : registrar(false))
        }}
      >
        <div className="cabecera-monto">
          <div className="alternar" role="group" aria-label="Tipo">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                disabled={corrigiendo}
                onClick={() => cambiarTipo(t)}
              >
                {t === 'expense' ? 'Gasto' : 'Ingreso'}
              </button>
            ))}
          </div>
          <label htmlFor="p-valor">Valor</label>
          <div className={`monto ${tipo === 'expense' ? 'gasto' : 'ingreso'}`}>
            <span aria-hidden="true">$</span>
            <input
              id="p-valor"
              className="num"
              // Pesos have no cents: digits only, a plain number pad.
              inputMode="numeric"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="0"
              style={{ width: `${Math.max(1, montoTexto.length) + 0.3}ch` }}
              value={montoTexto}
              onChange={(e) => setMontoTexto(agrupar(e.target.value))}
              onKeyDown={(e) => {
                // Enter with no category yet: the keyboard goes, so the shortcuts show; with one, the form saves.
                if (e.key === 'Enter' && !categoriaId) {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
              }}
            />
          </div>
        </div>

        {verAtajos && (
          <div className="repetir" role="group" aria-label="Repetir">
            <span className="apagado">Repetir</span>
            {atajos.map((h) => {
              const o = opciones.find((x) => x.id === h.categoriaId)
              const c = datos.cuentas.find((x) => x.id === h.cuentaId)
              return (
                <button
                  key={`${h.comercio}|${h.categoriaId}|${h.cuentaId}`}
                  type="button"
                  className="chip"
                  title={`${o ? tituloDe(o) : ''} · ${tipo === 'expense' ? 'sale de' : 'entra a'} ${c?.nombre ?? ''}`}
                  onClick={() => repetir(h)}
                >
                  {h.comercio}
                  {h.monto !== null && <span className="num apagado">{dinero(h.monto)}</span>}
                </button>
              )
            })}
          </div>
        )}

        {fijas ? (
          <div className="campo categoria-fija">
            <span className="apagado">Categoría</span> <b>{rutaDeCategoria(categoriaId, datos.categorias).texto}</b>
            <p className="nota">
              {devolucion
                ? `${devolucion}: la cuenta y la categoría son las de la compra.`
                : `Esta compra tiene devoluciones: su cuenta y su categoría no cambian aquí, y su valor no baja de lo devuelto (${dinero(devuelto)}).`}
            </p>
          </div>
        ) : (
          <CampoDeCategoria
            tipo={tipo}
            opciones={opciones}
            usos={usos}
            categoriaId={categoriaId}
            rutaDeRespaldo={rutaDeRespaldo}
            busquedaInicial={desde ? '' : busquedaInicial}
            alElegir={elegirCategoria}
          />
        )}

        <fieldset className="campo cuenta">
          <legend>{tipo === 'expense' ? 'Sale de' : 'Entra a'}</legend>
          <div className="cuenta-elegida">
            {cuenta ? (
              <>
                <Cara nombre={cuenta.nombre} foto={cuenta.foto} />
                <b>{cuenta.nombre}</b>
                {typeof saldo === 'number' && (
                  <span className="apagado saldo num">
                    saldo {saldo < 0 ? `−${dinero(-saldo)}` : dinero(saldo)}
                  </span>
                )}
              </>
            ) : (
              <span className="apagado">Sin cuenta para este tipo</span>
            )}
          </div>
          {!fijas && (
          <div className="chips">
            {chips.map((id) => {
              const c = datos.cuentas.find((x) => x.id === id)!
              return (
                <button key={id} type="button" className="chip" onClick={() => setCuentaId(id)}>
                  <Cara nombre={c.nombre} foto={c.foto} />
                  {c.nombre}
                </button>
              )
            })}
            <button type="button" className="chip" aria-expanded={otra} onClick={() => setOtra(!otra)}>
              Otra…
            </button>
          </div>
          )}
          {otra && !fijas && (
            <SelectorDeCuenta
              etiqueta="Otra cuenta"
              soloLista
              opciones={ofrecidas.map((c) => ({ id: c.id, nombre: c.nombre, foto: c.foto, detalle: '' }))}
              valor={cuentaId}
              alElegir={setCuentaId}
              alCerrar={() => setOtra(false)}
            />
          )}
        </fieldset>

        <button
          type="button"
          className="mas-detalles"
          aria-expanded={detalles}
          aria-controls="p-detalles"
          onClick={() => setDetalles(!detalles)}
        >
          <span>Más detalles</span>
          <span className="apagado resumen-detalles">
            {resumenDeDetalles || (detalles ? '' : 'Fecha, comercio, observaciones')}
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </button>

        {detalles && (
          <div id="p-detalles" className="detalles">
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="p-fecha">Fecha</label>
              <CampoDeFecha id="p-fecha" dia={dia} hoy={hoy} alCambiar={setDia} />
            </div>
            {!devolucion && (
            <div className="campo">
              <label htmlFor="p-comercio">Comercio</label>
              <CampoConSugerencias
                id="p-comercio"
                valor={comercio}
                alCambiar={cambiarComercio}
                sugerencias={sugerir(historial.comercios, comercio, categoriaId)}
                nombreDeLista="Sugerencias de comercio"
              />
            </div>
            )}
          </div>

          {montoSugerido !== null && (
          <p className="monto-sugerido">
            <span className="apagado">
              Casi siempre {dinero(montoSugerido)} en {comercio.trim()}
            </span>
            <button type="button" className="enlace" onClick={() => setMontoTexto(miles(montoSugerido))}>
              Usar {dinero(montoSugerido)}
            </button>
          </p>
        )}
        {puesta && (
            <p className="apagado categoria-puesta" role="status">
              Categoría {tituloDe(puesta)}, como las veces anteriores en {comercio.trim()}.
            </p>
          )}

          <div className="campo">
            <label htmlFor="p-nota">Observaciones</label>
            <CampoConSugerencias
              id="p-nota"
              valor={nota}
              alCambiar={setNota}
              sugerencias={sugerir(historial.notas, nota, categoriaId)}
              nombreDeLista="Sugerencias de observaciones"
              placeholder="Opcional"
            />
          </div>

          {ofreceFactura && (
            <div className="campo">
              <span className="etiqueta-de-campo">Factura o comprobante</span>
              {archivo ? (
                <div className="adjunto-elegido">
                  <span className="adjunto-nombre">{archivo.name}</span>
                  <button
                    type="button"
                    className="secundario"
                    aria-label="Quitar la factura"
                    disabled={guardando || registrado.current}
                    onClick={() => setArchivo(null)}
                  >
                    Quitar
                  </button>
                </div>
              ) : (
                <label className="adjuntar">
                  <input
                    type="file"
                    className="sk-sr"
                    aria-label="Factura o comprobante"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                    disabled={guardando}
                    onChange={(e) => {
                      elegirArchivo(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <span>Adjuntar foto o PDF</span>
                  <small>Opcional · o pega una captura con Ctrl+V</small>
                </label>
              )}
            </div>
          )}
          </div>
        )}

        {error && (
          <div role="alert" className="aviso">
            <span>{error.message}</span>
            {error.codigo === 'posible_duplicado' && !corrigiendo && (
              <button type="button" disabled={guardando} onClick={() => void registrar(true)}>
                Guardar igual
              </button>
            )}
          </div>
        )}

        {descartando ? (
          <div className="confirmar pie" role="alertdialog" aria-label="Descartar">
            <span>{corrigiendo ? '¿Descartar los cambios?' : `¿Descartar este ${tipo === 'expense' ? 'gasto' : 'ingreso'}?`}</span>
            <button type="button" className="peligro" onClick={() => alCerrar(huboCambios)}>
              Descartar
            </button>
            <button type="button" className="secundario" autoFocus onClick={() => setDescartando(false)}>
              Seguir editando
            </button>
          </div>
        ) : borrando ? (
          <div className="confirmar pie">
            <span>¿Borrar este movimiento?</span>
            <button type="button" className="peligro" disabled={guardando} onClick={() => void borrar()}>
              Sí, borrar
            </button>
            <button type="button" className="secundario" disabled={guardando} onClick={() => setBorrando(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <div className="acciones pie">
            <button type="submit" className="guardar" disabled={guardando}>
              {corrigiendo ? 'Guardar cambios' : textoDeGuardar(tipo, leerMonto(montoTexto))}
            </button>
            {/* A copy of a refund would be loose income: not linked to its purchase. */}
            {corrigiendo && alDuplicar && base && !devolucion && (
              <button type="button" className="secundario" disabled={guardando} onClick={() => alDuplicar(base)}>
                Duplicar
              </button>
            )}
            {corrigiendo && (
              <button type="button" className="secundario borrar-movimiento" disabled={guardando} onClick={() => setBorrando(true)}>
                Borrar
              </button>
            )}
          </div>
        )}
      </form>
    </aside>
  )
}
