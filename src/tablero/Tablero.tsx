import { useCallback, useEffect, useRef, useState } from 'react'
import { useCargaVisible } from '../core/cargaVisible'
import { guardarEnLaPestana, leerDeLaPestana } from '../core/recordado'
import { useSesion } from '../auth/sesion'
import { Ajustes, Avatar } from '../ajustes/Ajustes'
import { fotoGuardada } from '../core/preferencias'
import { agregarPendiente, enviarPendientes, guardarIgual, leerPendientes, quitarPendiente, type Pendiente } from '../movimientos/pendientes'
import { diaDe, mesDe, moverMes, resumenDelMes, type ResumenDelMes } from './calculo'
import type { FuenteDelTablero } from './fuente'
import { colorDe, dinero, nombreDelMes } from '../core/formato'
import type { FuenteDeMovimientos } from '../movimientos/fuente'
import { DesdeFactura } from '../facturas/DesdeFactura'
import { VisorDeFactura } from '../movimientos/VisorDeFactura'
import type { FuenteDeFacturas } from '../facturas/fuente'
import { ListaDeMovimientos } from '../movimientos/ListaDeMovimientos'
import { Panel } from '../movimientos/Panel'
import type { DatosDeMovimientos, FilaDeMovimiento } from '../movimientos/reglas'
import { PorCategoria } from './PorCategoria'
import { Cuentas } from '../cuentas/Cuentas'
import type { FuenteDeCuentas } from '../cuentas/fuente'
import { PanelDeCuenta, type VistaDeCuenta } from '../cuentas/PanelDeCuenta'
import { disponibleHoy, origenesConSaldo, puedeTransferir, type DatosDeCuentas } from '../cuentas/reglas'
import { PorVencer } from '../porvencer/PorVencer'
import type { FuenteDePorVencer } from '../porvencer/fuente'
import { porPagarEn30Dias, vencimientos, type DatosDePorVencer, type Vencimiento } from '../porvencer/reglas'
import { PanelDeRegla } from '../recurrentes/PanelDeRegla'
import { ErrorDelServidor } from '../movimientos/reglas'
import { EsqueletoDeCuentas, EsqueletoDelPlan, EsqueletoDeMovimientos, EsqueletoDeResumen, EsqueletoPorVencer } from './esqueletos'
import { PlanDeDeudas } from '../deudas/PlanDeDeudas'
import type { DatosDelPlan, FuenteDelPlan } from '../deudas/fuente'
import { Ayuda } from '../core/ui/Ayuda'

const mesLargo = (mes: string) => {
  const n = nombreDelMes(mes)
  return `${n[0].toUpperCase()}${n.slice(1)} ${mes.slice(0, 4)}`
}
const mesCorto = (mes: string) => {
  const n = nombreDelMes(mes)
  return `${n[0].toUpperCase()}${n.slice(1, 3)}`
}

/**
 * The month at a glance (option A of the proposals): what was spent
 * against the month before, by person, the income left, categories by
 * person, and the last six months. With [movimientos], the month's
 * list below it and the side panel to register and correct. With
 * [facturas] too, «Desde factura» registers an expense from a receipt.
 * With [cuentas], the «Cuentas» tab: today's balances and the accounts'
 * own side panel. With [porVencer], the «Por vencer» tab: bills coming due.
 * With [deudas], the «Deudas» tab: the plan to get out of debt.
 */
export function Tablero({
  fuente,
  movimientos,
  facturas,
  cuentas,
  porVencer,
  deudas,
  mesInicial,
  ahora = () => new Date(),
}: {
  fuente: FuenteDelTablero
  movimientos?: FuenteDeMovimientos
  /** Where receipts are uploaded and read; without it, no «Desde factura». */
  facturas?: FuenteDeFacturas
  /** Where the accounts are read and written; without it, no «Cuentas» tab. */
  cuentas?: FuenteDeCuentas
  /** Where the bills coming due are read; without it, no «Por vencer» tab. */
  porVencer?: FuenteDePorVencer
  /** Where the debt plan is read; without it, no «Deudas» tab. */
  deudas?: FuenteDelPlan
  /** Without it: the month open before an F5, else the current one. */
  mesInicial?: string
  /** The clock; tests fix it. */
  ahora?: () => Date
}) {
  const { usuario, salir } = useSesion()
  // Ajustes, and the photo put on this device (over Google's).
  const [enAjustes, setEnAjustes] = useState(false)
  const [fotoPropia, setFotoPropia] = useState(() => fotoGuardada(usuario?.email ?? null))
  const foto = fotoPropia ?? usuario?.foto ?? null
  const abrirAjustes = () => {
    abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEnAjustes(true)
  }
  const cerrarAjustes = useCallback(() => {
    setEnAjustes(false)
    // Opened from the phone's menu, its item is gone with the menu: the ⋯ takes the focus.
    const volver = abridor.current?.isConnected ? abridor.current : document.querySelector<HTMLElement>('button.mas-opciones')
    volver?.focus()
  }, [])
  const hoy = mesDe(new Date().toISOString())
  /** Today in Bogotá; a string, so the effect below reruns only when the day changes. */
  const diaDeHoy = diaDe(ahora())
  const [mes, setMesGuardado] = useState(
    () => mesInicial ?? leerDeLaPestana<string>('mes-del-tablero') ?? mesDe(new Date().toISOString()),
  )
  useEffect(() => guardarEnLaPestana('mes-del-tablero', mes), [mes])
  /** Which way the month name slides in. */
  const [direccion, setDireccion] = useState<'atras' | 'adelante' | null>(null)
  const setMes = (nuevo: string) => {
    setDireccion(nuevo < mes ? 'atras' : 'adelante')
    setMesGuardado(nuevo)
  }
  /** With its month: a reload of the same month keeps showing the old one. */
  const [cargado, setCargado] = useState<{ mes: string; r: ResumenDelMes } | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Bumped after a save so the dashboard and the list load again. */
  const [recarga, setRecarga] = useState(0)
  const [lista, setLista] = useState<{ mes: string; datos: DatosDeMovimientos } | null>(null)
  const [errorDeLista, setErrorDeLista] = useState<string | null>(null)
  /** `undefined`: closed; `null`: registering; a movement: correcting it. */
  const [enPanel, setEnPanel] = useState<FilaDeMovimiento | null | undefined>(undefined)
  const [aperturas, setAperturas] = useState(0)
  /** The movement a new registration copies (Duplicar), or none. */
  const [copia, setCopia] = useState<FilaDeMovimiento | null>(null)
  /** What a new expense from the Por categoría card starts with. */
  const [inicio, setInicio] = useState<{
    categoria?: string
    busqueda?: string
    monto?: number
    cuenta?: string
    comercio?: string
  } | null>(null)
  /** The expense just added from the card, while its Deshacer shows. */
  // The confirmation after a save: its words, and the new movement's id when it can be undone.
  const [anadido, setAnadido] = useState<{ id?: string; texto: string; error?: string } | null>(null)
  /** The receipt dialog's opening count while it is open; `null` when closed. */
  const [factura, setFactura] = useState<number | null>(null)
  /** The movement whose receipt is being seen (Ver factura). */
  const [viendoFactura, setViendoFactura] = useState<{ reciboId: string; titulo: string } | null>(null)
  const [datosDeCuentas, setDatosDeCuentas] = useState<DatosDeCuentas | null>(null)
  const [errorDeCuentas, setErrorDeCuentas] = useState<string | null>(null)
  /** The accounts panel: `undefined` when closed. */
  const [enCuentas, setEnCuentas] = useState<VistaDeCuenta | undefined>(undefined)
  const [datosPorVencer, setDatosPorVencer] = useState<DatosDePorVencer | null>(null)
  const [errorPorVencer, setErrorPorVencer] = useState<string | null>(null)
  const [datosDelPlan, setDatosDelPlan] = useState<DatosDelPlan | null>(null)
  const [errorDelPlan, setErrorDelPlan] = useState<string | null>(null)
  /** The recurring payment panel: `undefined` closed, `null` a new one, else the rule's id. */
  const [enRegla, setEnRegla] = useState<string | null | undefined>(undefined)
  /** The rule «Pagar» is paying: once its expense or installment is saved, it moves on. */
  const [porCumplir, setPorCumplir] = useState<{ id: string; nombre: string } | null>(null)
  /** Why a paid rule did not move on, while it shows. */
  const [avisoDeRegla, setAvisoDeRegla] = useState<string | null>(null)

  // Coming back to the tab after a while reloads everything: the phone may
  // have registered movements meanwhile, and a stale balance makes the
  // server reject a transfer the page said was covered.
  const ultimaCarga = useRef(Date.now())
  useEffect(() => {
    ultimaCarga.current = Date.now()
  }, [recarga])
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'hidden') return
      if (Date.now() - ultimaCarga.current < 30_000) return
      ultimaCarga.current = Date.now()
      setRecarga((n) => n + 1)
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [])

  useEffect(() => {
    let vivo = true
    setError(null)
    fuente
      .cargar(mes)
      .then(({ hogarId, datos }) => {
        if (vivo) setCargado({ mes, r: resumenDelMes({ ...datos, mes, hogarId, hoy: diaDeHoy }) })
      })
      .catch((e: Error) => {
        if (vivo) setError(`No se pudo cargar el mes. ${e.message}`)
      })
    return () => {
      vivo = false
    }
  }, [fuente, mes, recarga, diaDeHoy])

  useEffect(() => {
    if (!movimientos) return
    let vivo = true
    setErrorDeLista(null)
    movimientos
      .cargar(mes)
      .then((d) => {
        if (vivo) setLista({ mes, datos: d })
      })
      .catch((e: Error) => {
        if (vivo) setErrorDeLista(`No se pudieron cargar los movimientos. ${e.message}`)
      })
    return () => {
      vivo = false
    }
  }, [movimientos, mes, recarga])

  useEffect(() => {
    if (!cuentas) return
    let vivo = true
    setErrorDeCuentas(null)
    cuentas
      .cargar()
      .then((d) => {
        if (vivo) setDatosDeCuentas(d)
      })
      .catch((e: Error) => {
        if (vivo) setErrorDeCuentas(`No se pudieron cargar las cuentas. ${e.message}`)
      })
    return () => {
      vivo = false
    }
  }, [cuentas, recarga])

  useEffect(() => {
    if (!porVencer) return
    let vivo = true
    setErrorPorVencer(null)
    porVencer
      .cargar()
      .then((d) => {
        if (vivo) setDatosPorVencer(d)
      })
      .catch((e: Error) => {
        if (vivo) setErrorPorVencer(`No se pudieron cargar los vencimientos. ${e.message}`)
      })
    return () => {
      vivo = false
    }
  }, [porVencer, recarga])

  /** What had the focus when the panel opened; it gets it back on close. */
  const abridor = useRef<HTMLElement | null>(null)
  const abrirCuentas = (v: VistaDeCuenta) => {
    if (enCuentas === undefined) {
      abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    setEnCuentas(v)
  }
  const recargar = () => setRecarga((n) => n + 1)
  /** The accounts panel's own view changes; leaving Transferir forgets the rule being paid. */
  const cambiarVistaDeCuentas = (v: VistaDeCuenta | undefined) => {
    setEnCuentas(v)
    if (!v || v.v !== 'transferir') setPorCumplir(null)
  }
  /**
   * After «Pagar» saved, the rule moves to its next date (cumplir_regla_recurrente),
   * as the phone does. If that fails the payment stays: a notice says so.
   */
  const cumplir = async (r: { id: string; nombre: string }) => {
    if (!porVencer?.ejecutar || !datosPorVencer) return
    try {
      await porVencer.ejecutar('cumplir_regla_recurrente', { p_household_id: datosPorVencer.hogarId, p_id: r.id })
      recargar()
    } catch (e) {
      const motivo = e instanceof ErrorDelServidor ? ` ${e.message}` : ''
      setAvisoDeRegla(`El pago quedó guardado, pero ${r.nombre} no pasó a su próxima fecha.${motivo}`)
    }
  }
  const abrirRegla = (id: string | null) => {
    abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEnRegla(id)
  }
  const abrir = (m: FilaDeMovimiento | null) => {
    abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAperturas((n) => n + 1)
    setCopia(null)
    setInicio(null)
    setPorCumplir(null)
    setEnPanel(m)
  }
  /**
   * A new expense from the card: a category with one subcategory comes
   * chosen; otherwise its name is typed so its subcategories show.
   */
  const anadir = (categoriaId: string | null) => {
    const cats = lista?.datos.categorias ?? []
    // The leaves under it: straight under a category, or under a rubro's categories.
    const padres = new Set([categoriaId, ...cats.filter((c) => c.viva && c.padreId === categoriaId).map((c) => c.id)])
    const hijas = cats.filter((c) => c.viva && c.nivel === 'subcategory' && padres.has(c.padreId))
    const nombre = cats.find((c) => c.id === categoriaId)?.nombre
    abrir(null)
    setInicio(hijas.length === 1 ? { categoria: hijas[0].id } : nombre ? { busqueda: nombre } : {})
  }
  /**
   * A paid item in Por vencer opens what paid it: the expense, to correct
   * it; a card or debt payment (a transfer, not editable as an expense)
   * opens the account it went into, with its movements. The user's words:
   * «cuando le de click quiero que me lleve al movimiento».
   */
  const verPago = (v: Vencimiento) => {
    const fila = v.pagoId ? lista?.datos.movimientos.find((m) => m.id === v.pagoId) : undefined
    if (fila) return abrir(fila)
    const cuentaId = v.destinoId ?? v.cuentaId
    if (cuentas && datosDeCuentas && cuentaId) abrirCuentas({ v: 'detalle', id: cuentaId })
  }
  /** Pagar in Por vencer: a new expense with the bill's amount, category, account and name. */
  const pagar = (v: Vencimiento) => {
    const regla = v.tipo === 'regla' ? { id: v.id, nombre: v.nombre } : null
    // A card or a debt rule is paid with a transfer into it, as on the phone.
    if (v.destinoId) {
      if (!cuentas || !datosDeCuentas) return
      // The rule's (or principal) account when it covers the amount; else the
      // one with the most money that can reach the destination.
      const destino = datosDeCuentas.cuentas.find((c) => c.id === v.destinoId)
      const posibles = destino
        ? origenesConSaldo(datosDeCuentas.cuentas).filter((c) => puedeTransferir(c.tipo, destino.tipo))
        : []
      const pedida = posibles.find((c) => c.id === v.cuentaId)
      const origen =
        pedida && pedida.saldo >= v.monto
          ? pedida
          : posibles.reduce<(typeof posibles)[number] | undefined>((max, c) => (!max || c.saldo > max.saldo ? c : max), undefined)
      abrirCuentas({ v: 'transferir', origen: origen?.id ?? v.cuentaId ?? undefined, destino: v.destinoId, monto: v.monto })
      setPorCumplir(regla)
      return
    }
    abrir(null)
    setPorCumplir(regla)
    setInicio({
      categoria: v.categoriaId ?? undefined,
      monto: v.monto,
      cuenta: v.cuentaId ?? undefined,
      comercio: v.nombre,
    })
  }
  // Swaps the correction for a new movement copied from it. What opened the
  // correction keeps its claim on the focus.
  const duplicar = (m: FilaDeMovimiento) => {
    setAperturas((n) => n + 1)
    setCopia(m)
    setEnPanel(null)
  }
  const abrirFactura = () => {
    abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAperturas((n) => n + 1)
    setFactura(aperturas + 1)
  }
  const cerrarFactura = (guardado: boolean) => {
    setFactura(null)
    if (guardado) setRecarga((n) => n + 1)
  }
  // Movements registered without network, waiting on this device.
  const correo = usuario?.email ?? null
  const [pendientes, setPendientes] = useState(() => leerPendientes(correo))
  const [enviandoPendientes, setEnviandoPendientes] = useState(false)
  const ejecutarMovimiento = movimientos?.ejecutar
  const enviar = useCallback(async () => {
    if (!ejecutarMovimiento || leerPendientes(correo).every((p) => p.error)) return
    setEnviandoPendientes(true)
    try {
      if ((await enviarPendientes(correo, ejecutarMovimiento)) > 0) setRecarga((n) => n + 1)
    } finally {
      setEnviandoPendientes(false)
    }
  }, [correo, ejecutarMovimiento])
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
  const quedoPendiente = (p: Pendiente) => {
    if (!agregarPendiente(correo, p)) return false
    setEnPanel(undefined)
    setPorCumplir(null)
    setInicio(null)
    setAnadido({ texto: `Sin conexión: ${p.resumen} quedó en este teléfono y se enviará al volver la señal.` })
    return true
  }

  const cerrar = (guardado: boolean, idNuevo?: string, aviso?: string) => {
    setEnPanel(undefined)
    if (guardado) setRecarga((n) => n + 1)
    if (guardado && idNuevo && porCumplir) void cumplir(porCumplir)
    setPorCumplir(null)
    // A rule's payment also moved the rule on: undoing only the movement would skip the bill.
    if (guardado && aviso) setAnadido({ id: porCumplir ? undefined : idNuevo, texto: aviso })
    setInicio(null)
  }
  /** Deletes from the row menu; a rejection goes back to the menu to show. */
  const borrarDesdeLaLista = async (m: FilaDeMovimiento) => {
    if (!movimientos) return
    await movimientos.ejecutar('borrar_movimiento', { p_id: m.id })
    setRecarga((n) => n + 1)
  }
  const deshacer = async (id: string) => {
    if (!movimientos) return
    try {
      await movimientos.ejecutar('borrar_movimiento', { p_id: id })
      setAnadido(null)
      setRecarga((n) => n + 1)
    } catch (e) {
      setAnadido({ id, texto: '', error: e instanceof Error ? e.message : 'No se pudo deshacer.' })
    }
  }
  // The undo offer goes away on its own after a while.
  useEffect(() => {
    if (!anadido || anadido.error) return
    const t = setTimeout(() => setAnadido(null), anadido.id ? 8000 : 4000)
    return () => clearTimeout(t)
  }, [anadido])
  useEffect(() => {
    if (!avisoDeRegla) return
    const t = setTimeout(() => setAvisoDeRegla(null), 8000)
    return () => clearTimeout(t)
  }, [avisoDeRegla])
  useEffect(() => {
    if (enPanel === undefined && factura === null && enCuentas === undefined && enRegla === undefined && abridor.current?.isConnected) {
      abridor.current.focus()
      abridor.current = null
    }
  }, [enPanel, factura, enCuentas, enRegla])
  const reintentar = () => {
    setError(null)
    setErrorDeLista(null)
    setErrorDeCuentas(null)
    setErrorPorVencer(null)
    setErrorDelPlan(null)
    setRecarga((n) => n + 1)
  }
  // ← and → change the month, unless a field is typing or the panel is open.
  const teclaDeMes = useRef<(e: KeyboardEvent) => void>(() => {})
  teclaDeMes.current = (e) => {
    const t = e.target
    if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
    if (enPanel !== undefined || enCuentas !== undefined || enRegla !== undefined || factura !== null || viendoFactura !== null || e.ctrlKey || e.metaKey || e.altKey) return
    // On a tab the arrows move between tabs; Por vencer and Deudas have no month to change.
    if (t instanceof HTMLElement && t.getAttribute('role') === 'tab') return
    if (!usaMes) return
    if (e.key === 'ArrowLeft') setMes(moverMes(mes, -1))
    else if (e.key === 'ArrowRight' && mes < hoy) setMes(moverMes(mes, 1))
  }
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => teclaDeMes.current(e)
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])

  // Only a new month shows the skeleton. A reload after saving keeps the
  // page (and the list's filters) until the new numbers arrive.
  const resumen = cargado?.mes === mes ? cargado.r : null
  const esqueleto = useCargaVisible(!error && !resumen)
  const esqueletoDeCuentas = useCargaVisible(!!cuentas && !errorDeCuentas && !datosDeCuentas)
  const esqueletoPorVencer = useCargaVisible(!!porVencer && !errorPorVencer && !datosPorVencer)
  const listaDelMes = lista?.mes === mes ? lista.datos : null
  const [pestanaGuardadaAhora, setPestana] = useState<Pestana>(pestanaGuardada)
  const elegirPestana = (p: Pestana) => {
    setPestana(p)
    guardarPestana(p)
    cambiarVistaDeCuentas(undefined)
  }
  // A tab whose source is missing is not offered; without either, no tabs.
  const ofrecida = { resumen: true, movimientos: !!movimientos, cuentas: !!cuentas, porvencer: !!porVencer, deudas: !!deudas }
  const pestanas = PESTANAS.filter((p) => ofrecida[p.id])
  const pestana = pestanas.some((p) => p.id === pestanaGuardadaAhora) ? pestanaGuardadaAhora : 'resumen'
  const verResumen = pestana === 'resumen'

  // While the month runs, the income card leads with the money in liquid
  // accounts today (phone repo: «de verdad tengo 1400000»).
  const [disponible, setDisponible] = useState<number | null>(null)
  const mesDeHoy = diaDeHoy.slice(0, 7)
  useEffect(() => {
    if (!cuentas || !verResumen || mes !== mesDeHoy) {
      setDisponible(null)
      return
    }
    let vivo = true
    cuentas
      .cargar()
      .then((d) => {
        if (vivo) setDisponible(disponibleHoy(d.cuentas))
      })
      .catch(() => {
        if (vivo) setDisponible(null)
      })
    return () => {
      vivo = false
    }
  }, [cuentas, verResumen, mes, mesDeHoy, recarga])

  const verLista = pestana === 'movimientos'
  const verCuentas = pestana === 'cuentas'
  const verPorVencer = pestana === 'porvencer'
  const verDeudas = pestana === 'deudas'
  /** Por vencer and Deudas count from today: the month selector would change nothing there. */
  const usaMes = !verPorVencer && !verDeudas
  // The plan loads when its tab opens (and again on every visit, keeping
  // the last plan on screen meanwhile): nothing else needs it.
  useEffect(() => {
    if (!deudas || !verDeudas) return
    let vivo = true
    setErrorDelPlan(null)
    deudas
      .cargar()
      .then((d) => {
        if (vivo) setDatosDelPlan(d)
      })
      .catch((e: Error) => {
        if (vivo) setErrorDelPlan(`No se pudo cargar el plan de deudas. ${e.message}`)
      })
    return () => {
      vivo = false
    }
  }, [deudas, verDeudas, recarga])
  const esqueletoDelPlan = useCargaVisible(!!deudas && !errorDelPlan && !datosDelPlan)
  /** The badge: unpaid bills due in the next 30 days. */
  /** The tabs pattern: one Tab stop, and ←, →, Inicio and Fin move between tabs. */
  const moverEntrePestanas = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = pestanas.findIndex((p) => p.id === pestana)
    const destino =
      e.key === 'ArrowRight' ? (i + 1) % pestanas.length
      : e.key === 'ArrowLeft' ? (i - 1 + pestanas.length) % pestanas.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? pestanas.length - 1
      : null
    if (destino === null) return
    e.preventDefault()
    elegirPestana(pestanas[destino].id)
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[destino]?.focus()
  }
  // The floating «+» steps aside while the page goes down (it covered the
  // chart's current month) and comes back as soon as it goes up.
  const [flotanteOculto, setFlotanteOculto] = useState(false)
  const [menuFlotante, setMenuFlotante] = useState(false)
  const flotante = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuFlotante) return
    const fuera = (e: PointerEvent) => {
      if (!flotante.current?.contains(e.target as Node)) setMenuFlotante(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuFlotante(false)
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [menuFlotante])
  useEffect(() => {
    let antes = window.scrollY
    const alMover = () => {
      const ahora = window.scrollY
      if (Math.abs(ahora - antes) < 8) return
      const bajando = ahora > antes && ahora > 80
      setFlotanteOculto(bajando)
      if (bajando) setMenuFlotante(false)
      antes = ahora
    }
    window.addEventListener('scroll', alMover, { passive: true })
    return () => window.removeEventListener('scroll', alMover)
  }, [])
  // It also steps aside while it would sit on a chart ([data-sin-flotante]),
  // so no bar or week total is ever under it, even with the page at rest.
  const [tapaGrafico, setTapaGrafico] = useState(false)
  const lugarDelFlotante = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let cuadro = 0
    const medir = () => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => {
        const lugar = lugarDelFlotante.current?.getBoundingClientRect()
        if (!lugar || lugar.width === 0) return setTapaGrafico(false)
        const encima = [...document.querySelectorAll('[data-sin-flotante]')].some((el) => {
          const r = el.getBoundingClientRect()
          return r.left < lugar.right && r.right > lugar.left && r.top < lugar.bottom && r.bottom > lugar.top
        })
        setTapaGrafico(encima)
      })
    }
    medir()
    window.addEventListener('scroll', medir, { passive: true })
    window.addEventListener('resize', medir)
    // Data arriving or a tab change moves the charts without any scroll.
    const observador = new MutationObserver(medir)
    observador.observe(document.body, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('scroll', medir)
      window.removeEventListener('resize', medir)
      observador.disconnect()
    }
  }, [])
  const porPagar = datosPorVencer ? porPagarEn30Dias(vencimientos(datosPorVencer, diaDeHoy), diaDeHoy).length : 0

  return (
    <div className={`marco ${enPanel !== undefined || enCuentas !== undefined || enRegla !== undefined || enAjustes ? 'con-panel' : ''}`}>
      <header className="barra">
        <span className="marca-texto">Finanzas del hogar</span>
        {usaMes && (
        <nav className="selector-mes" aria-label="Mes">
          <button className="flecha" aria-label="Mes anterior" onClick={() => setMes(moverMes(mes, -1))}>
            ‹
          </button>
          <span className="mes-visible" aria-live="polite">
            <span key={mes} data-dir={direccion ?? undefined}>
              {mesLargo(mes)}
            </span>
          </span>
          <button
            className="flecha"
            aria-label="Mes siguiente"
            disabled={mes >= hoy}
            onClick={() => setMes(moverMes(mes, 1))}
          >
            ›
          </button>
        </nav>
        )}
        {verCuentas && (
          <span className="apagado saldos-de-hoy">
            Saldos al {Number(diaDeHoy.slice(8))} de {nombreDelMes(diaDeHoy.slice(0, 7))}
          </span>
        )}
        <button type="button" className="perfil-boton correo" aria-label="Ajustes" onClick={abrirAjustes}>
          <Avatar foto={foto} nombre={usuario?.nombre ?? null} correo={usuario?.email ?? null} tam={32} />
          <span className="perfil-nombre">{usuario?.nombre ?? usuario?.email}</span>
        </button>
        <button className="secundario salir" onClick={() => void salir()}>
          Salir
        </button>
        {/* Phone: Salir and «Desde factura» go into ⋯, so the month shares the top row. */}
        <MenuDeLaBarra
          correo={usuario?.email ?? null}
          nombre={usuario?.nombre ?? null}
          foto={foto}
          alAjustes={abrirAjustes}
          alDesdeFactura={movimientos && facturas && lista ? abrirFactura : undefined}
          alSalir={() => void salir()}
        />
      </header>

      <main className="contenido">
        {pendientes.length > 0 && (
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
        )}
        {/* The tabs and, on their right, the actions: in the page's flow, so
            they never cover a row. They stay mounted while a panel is open
            (CSS hides them) so the focus can come back on close. */}
        {(pestanas.length > 1 || movimientos || verCuentas) && (
          <div className="fila-de-pestanas">
            {pestanas.length > 1 && (
              <div className="pestanas" role="tablist" aria-label="Vista" onKeyDown={moverEntrePestanas}>
                {pestanas.map((p) => (
                  <button
                    key={p.id}
                    role="tab"
                    className="pestana"
                    aria-selected={pestana === p.id}
                    tabIndex={pestana === p.id ? 0 : -1}
                    onClick={() => elegirPestana(p.id)}
                  >
                    <span className="glifo icono-pestana" data-glifo={p.glifo} aria-hidden="true" />
                    <span className="nombre-pestana">{p.nombre}</span>
                    {p.id === 'porvencer' && porPagar > 0 && <span className="insignia-de-pestana">{porPagar}</span>}
                  </button>
                ))}
              </div>
            )}
            {(movimientos || verCuentas) && (
              <div className="acciones-del-tablero" role="toolbar" aria-label="Acciones">
                {verCuentas && (
                  <>
                    <button className="secundario de-cuentas" disabled={!datosDeCuentas} onClick={() => abrirCuentas({ v: 'nueva' })}>
                      Nueva cuenta
                    </button>
                    <button className="secundario de-cuentas" disabled={!datosDeCuentas} onClick={() => abrirCuentas({ v: 'transferir' })}>
                      Transferir
                    </button>
                  </>
                )}
                {movimientos && facturas && (
                  <button className="secundario desde-factura" disabled={!lista} onClick={abrirFactura}>
                    Desde factura
                  </button>
                )}
                {movimientos && (
                  <button className="registrar" disabled={!lista} onClick={() => abrir(null)}>
                    + Registrar
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {/* Phone: the same «+ Registrar» as a floating button, reachable from anywhere in a long list (CSS shows it). */}
        {movimientos && (
          <div className="flotante" ref={flotante}>
            {/* Where the «+» rests, never moved: what the chart check measures. */}
            <span className="lugar-del-flotante" ref={lugarDelFlotante} aria-hidden="true" />
            {/* On Cuentas the «+» also holds the tab's own actions, so they need no row on top. */}
            {menuFlotante && verCuentas && (
              <div className="menu-del-mas">
                <button type="button" onClick={() => { setMenuFlotante(false); abrir(null) }}>
                  Registrar movimiento
                </button>
                <button type="button" disabled={!datosDeCuentas} onClick={() => { setMenuFlotante(false); abrirCuentas({ v: 'transferir' }) }}>
                  Transferir
                </button>
                <button type="button" disabled={!datosDeCuentas} onClick={() => { setMenuFlotante(false); abrirCuentas({ v: 'nueva' }) }}>
                  Nueva cuenta
                </button>
              </div>
            )}
            <button
              className={`registrar-flotante${flotanteOculto || (tapaGrafico && !menuFlotante) ? ' oculto' : ''}`}
              aria-label={verCuentas ? 'Agregar' : 'Registrar movimiento'}
              aria-expanded={verCuentas ? menuFlotante : undefined}
              disabled={!lista}
              onClick={() => (verCuentas ? setMenuFlotante(!menuFlotante) : abrir(null))}
            >
              {/* Drawn, not typed: a font's «+» sits off the middle. */}
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
        {error && <Fallo texto={error} alReintentar={reintentar} />}
        {!error && esqueleto && (verResumen || verLista) && <Esqueleto mes={mes} conResumen={verResumen} conLista={verLista} />}
        {verResumen && resumen && !esqueleto && (
          <Contenido
            mes={mes}
            r={resumen}
            disponible={disponible}
            alAnadir={movimientos && lista ? anadir : undefined}
          />
        )}
        {verLista && errorDeLista && <Fallo texto={errorDeLista} alReintentar={reintentar} />}
        {verLista && !errorDeLista && listaDelMes && !esqueleto && (
          <ListaDeMovimientos
            mes={mes}
            datos={listaDelMes}
            alElegir={abrir}
            alDuplicar={duplicar}
            alBorrar={borrarDesdeLaLista}
            alBuscarEnTodo={movimientos?.buscar ? (q) => movimientos.buscar!(q) : undefined}
            alVerFactura={
              movimientos?.factura
                ? (m, titulo) => {
                    abridor.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
                    if (m.reciboId) setViendoFactura({ reciboId: m.reciboId, titulo })
                  }
                : undefined
            }
          />
        )}
        {verCuentas && errorDeCuentas && <Fallo texto={errorDeCuentas} alReintentar={reintentar} />}
        {verCuentas && !errorDeCuentas && esqueletoDeCuentas && <EsqueletoDeCuentas />}
        {verPorVencer && errorPorVencer && <Fallo texto={errorPorVencer} alReintentar={reintentar} />}
        {verPorVencer && !errorPorVencer && esqueletoPorVencer && (
          <EsqueletoPorVencer hoy={diaDeHoy} conReglas={!!porVencer?.ejecutar} />
        )}
        {verPorVencer && !errorPorVencer && datosPorVencer && !esqueletoPorVencer && (
          <PorVencer
            datos={datosPorVencer}
            hoy={diaDeHoy}
            alPagar={movimientos && lista ? pagar : undefined}
            alVerPago={movimientos && lista ? verPago : undefined}
            puedeTransferir={!!cuentas && !!datosDeCuentas}
            alNuevaRegla={porVencer?.ejecutar && lista ? () => abrirRegla(null) : undefined}
            alEditarRegla={porVencer?.ejecutar && lista ? abrirRegla : undefined}
          />
        )}
        {verDeudas && errorDelPlan && <Fallo texto={errorDelPlan} alReintentar={reintentar} />}
        {verDeudas && !errorDelPlan && esqueletoDelPlan && <EsqueletoDelPlan />}
        {verDeudas && !errorDelPlan && datosDelPlan && !esqueletoDelPlan && <PlanDeDeudas datos={datosDelPlan} mesUno={diaDeHoy.slice(0, 7)} />}
        {verCuentas && !errorDeCuentas && datosDeCuentas && !esqueletoDeCuentas && (
          <Cuentas
            datos={datosDeCuentas}
            seleccionada={enCuentas && 'id' in enCuentas ? enCuentas.id : null}
            alElegir={(id) => abrirCuentas({ v: 'detalle', id })}
          />
        )}
      </main>

      {movimientos && facturas && lista && factura !== null && (
        <DesdeFactura
          key={factura}
          datos={lista.datos}
          fuente={facturas}
          movimientos={movimientos}
          ahora={ahora}
          alCerrar={cerrarFactura}
        />
      )}

      {movimientos?.factura && viendoFactura && (
        <VisorDeFactura
          titulo={viendoFactura.titulo}
          cargar={() => movimientos.factura!(viendoFactura.reciboId)}
          alCerrar={() => {
            setViendoFactura(null)
            abridor.current?.focus()
          }}
        />
      )}

      {movimientos && lista && enPanel !== undefined && (
        <Panel
          key={aperturas}
          datos={lista.datos}
          original={enPanel}
          copia={copia}
          categoriaInicial={inicio?.categoria}
          busquedaInicial={inicio?.busqueda}
          montoInicial={inicio?.monto}
          cuentaInicial={inicio?.cuenta}
          comercioInicial={inicio?.comercio}
          fuente={movimientos}
          facturas={facturas}
          ahora={ahora}
          alCerrar={cerrar}
          alDuplicar={duplicar}
          // A rule's payment also moves the rule on: that one needs the server now.
          alQuedarPendiente={porCumplir ? undefined : quedoPendiente}
        />
      )}

      {cuentas && datosDeCuentas && enCuentas !== undefined && (
        <PanelDeCuenta
          datos={datosDeCuentas}
          vista={enCuentas}
          mes={mes}
          fuente={cuentas}
          alCambiarVista={cambiarVistaDeCuentas}
          alGuardar={() => {
            recargar()
            // A transfer «Pagar» opened for a debt rule: the rule moves on.
            if (porCumplir && enCuentas.v === 'transferir') {
              void cumplir(porCumplir)
              setPorCumplir(null)
            }
          }}
        />
      )}

      {porVencer?.ejecutar && datosPorVencer && lista && enRegla !== undefined && (
        <PanelDeRegla
          key={enRegla ?? 'nueva'}
          datos={lista.datos}
          deudas={datosPorVencer.deudas ?? []}
          regla={enRegla === null ? null : (datosPorVencer.reglas.find((r) => r.id === enRegla) ?? null)}
          hoy={diaDeHoy}
          ejecutar={(f, p) => porVencer.ejecutar!(f, p)}
          alCerrar={(guardado) => {
            setEnRegla(undefined)
            if (guardado) recargar()
          }}
        />
      )}

      {enAjustes && <Ajustes fotoPropia={fotoPropia} alCambiarFoto={setFotoPropia} alCerrar={cerrarAjustes} />}

      {avisoDeRegla && (
        <div role="status" aria-label="Pago recurrente" className="aviso-flotante">
          <span>{avisoDeRegla}</span>
          <button type="button" className="secundario" onClick={() => setAvisoDeRegla(null)}>
            Entendido
          </button>
        </div>
      )}

      {anadido && (
        <div role="status" aria-label="Movimiento guardado" className="aviso-flotante aviso-guardado">
          {!anadido.error && (
            <svg className="visto" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <span>{anadido.error ?? anadido.texto}</span>
          {anadido.id ? (
            <button type="button" className="secundario" onClick={() => void deshacer(anadido.id!)}>
              {anadido.error ? 'Reintentar' : 'Deshacer'}
            </button>
          ) : (
            <button type="button" className="secundario" aria-label="Cerrar aviso" onClick={() => setAnadido(null)}>
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Fallo({ texto, alReintentar }: { texto: string; alReintentar: () => void }) {
  return (
    <div role="alert" className="tarjeta fallo">
      <p className="error">{texto}</p>
      <button className="secundario" onClick={alReintentar}>
        Reintentar
      </button>
    </div>
  )
}

/**
 * The dashboard's shape while the month loads. Sizes measured on the live
 * page at 1920px: top cards 128px, matrix and chart cards 287px, list search
 * 44px and rows 62px. Below 900px the grid is one column, as the real one.
 */
function Esqueleto({ mes, conResumen, conLista }: { mes: string; conResumen: boolean; conLista: boolean }) {
  return (
    <div aria-busy="true" className="sk-delay">
      <p role="status" className="sk-sr">
        Cargando {nombreDelMes(mes)}…
      </p>
      {conResumen && <EsqueletoDeResumen />}
      {conLista && <EsqueletoDeMovimientos mes={mes} />}
    </div>
  )
}

type Pestana = 'resumen' | 'movimientos' | 'cuentas' | 'porvencer' | 'deudas'
/** `$11,7 M`, `$850 mil`: a bar's total, where a full amount does not fit. */
function cifraCorta(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (n >= 1_000) return `$${Math.round(n / 1_000)} mil`
  return dinero(n)
}

/** Phone: the ⋯ of the top bar, with the account, «Desde factura» and Salir. */
function MenuDeLaBarra({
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

/** `glifo`: the Material Symbol the phone's bottom bar shows over the name (CSS hides it on wide screens). */
const PESTANAS: { id: Pestana; nombre: string; glifo: string }[] = [
  { id: 'resumen', nombre: 'Resumen', glifo: 'insights' },
  { id: 'movimientos', nombre: 'Movimientos', glifo: 'receipt_long' },
  { id: 'cuentas', nombre: 'Cuentas', glifo: 'account_balance_wallet' },
  { id: 'porvencer', nombre: 'Por vencer', glifo: 'calendar_month' },
  { id: 'deudas', nombre: 'Deudas', glifo: 'credit_score' },
]
const CLAVE_DE_PESTANA = 'pestana-del-tablero'

/** The tab left open last time, in this browser; Resumen the first time. */
function pestanaGuardada(): Pestana {
  try {
    const guardada = localStorage.getItem(CLAVE_DE_PESTANA)
    return PESTANAS.some((p) => p.id === guardada) ? (guardada as Pestana) : 'resumen'
  } catch {
    return 'resumen'
  }
}

function guardarPestana(p: Pestana) {
  try {
    localStorage.setItem(CLAVE_DE_PESTANA, p)
  } catch {
    // Blocked storage (private window): the tab just is not remembered.
  }
}

/** Days before this one in a running month read as "Día N de M", not as a percentage. */
const DIAS_PARA_COMPARAR = 5

function diasDelMes(mes: string): number {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

function Contenido({
  mes,
  r,
  disponible = null,
  alAnadir,
}: {
  mes: string
  r: ResumenDelMes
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

