import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCargaVisible } from '../core/cargaVisible'
import { guardarEnLaPestana, leerDeLaPestana } from '../core/recordado'
import { useSesion } from '../auth/contexto'
import { Avatar } from '../ajustes/Avatar'
import { fotoGuardada } from '../core/preferencias'
import { agregarPendiente, leerPendientes, type Pendiente } from '../movimientos/pendientes'
import { AvisoDePendientes } from '../movimientos/AvisoDePendientes'
import { filasPendientes, movimientoDePendiente } from '../movimientos/pendientesEnPantalla'
import { diaDe, mesDe, moverMes, resumenDelMes } from './calculo'
import type { FuenteDelTablero } from './fuente'
import { nombreDelMes } from '../core/formato'
import type { FuenteDeMovimientos } from '../movimientos/fuente'
import type { FuenteDeFacturas } from '../facturas/fuente'
import { ListaDeMovimientos } from '../movimientos/ListaDeMovimientos'
import { Panel } from '../movimientos/Panel'
import type { DatosDeMovimientos, FilaDeMovimiento } from '../movimientos/reglas'
import type { FuenteDeCuentas } from '../cuentas/fuente'
import type { VistaDeCuenta } from '../cuentas/PanelDeCuenta'
import { Ajustes, Cuentas, DesdeFactura, PanelDeCuenta, PanelDeRegla, PlanDeDeudas, PorVencer, precargarTodo, VisorDeFactura } from './diferidos'
import { disponibleHoy, origenesConSaldo, puedeTransferir, type DatosDeCuentas } from '../cuentas/reglas'
import type { FuenteDePorVencer } from '../porvencer/fuente'
import { porPagarEn30Dias, vencimientos, type DatosDePorVencer, type Vencimiento } from '../porvencer/reglas'
import { ErrorDelServidor } from '../movimientos/reglas'
import { EsqueletoDeCuentas, EsqueletoDelPlan, EsqueletoDeMovimientos, EsqueletoDeResumen, EsqueletoPorVencer } from './esqueletos'
import type { DatosDelPlan, FuenteDelPlan } from '../deudas/fuente'
import { MenuDeLaBarra } from './MenuDeLaBarra'
import { guardarPestana, pestanaGuardada, PESTANAS, type Pestana } from './pestanas'
import { Contenido } from './Contenido'
import { olvidarPresupuestosDeEsteNavegador, presupuestosDeEsteNavegador, type Presupuestos } from './presupuestos'

const mesLargo = (mes: string) => {
  const n = nombreDelMes(mes)
  return `${n[0].toUpperCase()}${n.slice(1)} ${mes.slice(0, 4)}`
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
  const [cargado, setCargado] = useState<{
    mes: string
    /** What resumenDelMes reads; the summary adds what waits on this device. */
    entrada: Parameters<typeof resumenDelMes>[0]
    presupuestos: Presupuestos
    rubros: string[]
  } | null>(null)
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
        if (vivo)
          setCargado({
            mes,
            entrada: { ...datos, mes, hogarId, hoy: diaDeHoy },
            presupuestos: datos.presupuestos ?? {},
            rubros: datos.categorias.filter((c) => c.nivel === 'rubro').map((c) => c.id),
          })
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
  // The other tabs and panels, fetched once the first screen is up.
  useEffect(() => {
    const t = setTimeout(() => void precargarTodo().catch(() => {}), 1500)
    return () => clearTimeout(t)
  }, [])
  const correo = usuario?.email ?? null
  // Signing out drops what was not sent: with some waiting, it asks first.
  const [sinEnviarAlSalir, setSinEnviarAlSalir] = useState(0)
  const pedirSalir = () => {
    const n = leerPendientes(correo).length
    if (n > 0) setSinEnviarAlSalir(n)
    else void salir()
  }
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
  // Movements registered without network show and count before they reach the server.
  const [pendientes, setPendientes] = useState(() => leerPendientes(correo))
  useEffect(() => {
    const leer = () => setPendientes(leerPendientes(correo))
    leer()
    window.addEventListener('pendientes', leer)
    window.addEventListener('storage', leer)
    return () => {
      window.removeEventListener('pendientes', leer)
      window.removeEventListener('storage', leer)
    }
  }, [correo])
  const datosDeLaLista = lista?.datos
  const sinEnviar = useMemo(
    () => (datosDeLaLista ? filasPendientes(pendientes, datosDeLaLista) : []),
    [pendientes, datosDeLaLista],
  )
  const entrada = cargado?.mes === mes ? cargado.entrada : null
  const resumen = useMemo(() => {
    if (!entrada) return null
    if (!datosDeLaLista || sinEnviar.length === 0) return resumenDelMes(entrada)
    const ids = new Set(entrada.movimientos.map((m) => m.id))
    const extra = sinEnviar.filter((f) => !ids.has(f.id)).map((f) => movimientoDePendiente(f, datosDeLaLista))
    return resumenDelMes({ ...entrada, movimientos: [...entrada.movimientos, ...extra] })
  }, [entrada, sinEnviar, datosDeLaLista])
  const presupuestos = cargado?.mes === mes ? cargado.presupuestos : undefined
  const fijarPresupuestos = fuente.fijarPresupuestos?.bind(fuente)
  const guardarPresupuestos = fijarPresupuestos
    ? async (cambios: Record<string, number | null>) => {
        await fijarPresupuestos(mes, cambios)
        recargar()
      }
    : undefined

  // Budgets used to live in this browser: the first load of the current
  // month carries over the ones the database does not have yet, then
  // forgets them here. Rubros of another household are left out.
  const llevados = useRef(false)
  useEffect(() => {
    if (!fijarPresupuestos || !cargado || cargado.mes !== mesDe(ahora().toISOString()) || llevados.current) return
    const locales = presupuestosDeEsteNavegador()
    if (Object.keys(locales).length === 0) return
    llevados.current = true
    const cambios = Object.fromEntries(
      Object.entries(locales).filter(([id]) => cargado.rubros.includes(id) && !(id in cargado.presupuestos)),
    )
    const listo = Object.keys(cambios).length > 0 ? fijarPresupuestos(cargado.mes, cambios).then(recargar) : Promise.resolve()
    listo.then(olvidarPresupuestosDeEsteNavegador, () => {
      llevados.current = false
    })
  }, [cargado, fijarPresupuestos, ahora])
  const esqueleto = useCargaVisible(!error && !resumen)
  const esqueletoDeCuentas = useCargaVisible(!!cuentas && !errorDeCuentas && !datosDeCuentas)
  const esqueletoPorVencer = useCargaVisible(!!porVencer && !errorPorVencer && !datosPorVencer)
  const listaDelMes = useMemo(() => {
    if (lista?.mes !== mes) return null
    const delMes = sinEnviar.filter((f) => mesDe(f.fecha) === mes)
    return delMes.length ? { ...lista.datos, movimientos: [...lista.datos.movimientos, ...delMes] } : lista.datos
  }, [lista, mes, sinEnviar])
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
        <button className="secundario salir" onClick={pedirSalir}>
          Salir
        </button>
        {/* Phone: Salir and «Desde factura» go into ⋯, so the month shares the top row. */}
        <MenuDeLaBarra
          correo={usuario?.email ?? null}
          nombre={usuario?.nombre ?? null}
          foto={foto}
          alAjustes={abrirAjustes}
          alDesdeFactura={movimientos && facturas && lista ? abrirFactura : undefined}
          alSalir={pedirSalir}
        />
      </header>

      <main className="contenido">
        <AvisoDePendientes correo={correo} ejecutar={movimientos?.ejecutar} alEnviar={recargar} />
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
            presupuestos={presupuestos}
            alGuardarPresupuestos={guardarPresupuestos}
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
            alBuscarEnTodo={movimientos?.buscar?.bind(movimientos)}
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
        <Suspense
          fallback={
            verCuentas ? <EsqueletoDeCuentas /> : verPorVencer ? <EsqueletoPorVencer hoy={diaDeHoy} conReglas={!!porVencer?.ejecutar} /> : verDeudas ? <EsqueletoDelPlan /> : null
          }
        >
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
        </Suspense>
      </main>

      {/* The panels opened on request; each shows once its code is in. */}
      <Suspense fallback={null}>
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
          mes={mes}
          presupuestos={presupuestos}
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

      {enAjustes && <Ajustes fotoPropia={fotoPropia} alCambiarFoto={setFotoPropia} alCerrar={cerrarAjustes} alSalir={pedirSalir} />}
      </Suspense>

      {sinEnviarAlSalir > 0 && (
        <div role="alertdialog" aria-label="Salir con movimientos sin enviar" className="aviso-flotante confirmar-salida">
          <span>
            {sinEnviarAlSalir === 1 ? 'Tienes 1 movimiento sin enviar' : `Tienes ${sinEnviarAlSalir} movimientos sin enviar`}. Si
            sales ahora se borran de este navegador y no llegan a la cuenta.
          </span>
          <button type="button" className="secundario" autoFocus onClick={() => setSinEnviarAlSalir(0)}>
            Quedarme
          </button>
          <button type="button" className="secundario" onClick={() => void salir()}>
            Salir y borrarlos
          </button>
        </div>
      )}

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


