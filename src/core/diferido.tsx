import { createElement, lazy, type ComponentType } from 'react'

/**
 * A component whose code comes in its own file, fetched the first time it
 * shows (in a `<Suspense>`). Once fetched it renders at once, without
 * suspending again. `precargar` fetches it ahead: the app does it for all
 * of them once the first screen is up, so the service worker keeps them
 * and every part opens offline too.
 */
export function diferido<P extends object>(cargar: () => Promise<ComponentType<P>>) {
  let listo: ComponentType<P> | null = null
  let pedido: Promise<ComponentType<P>> | null = null
  const precargar = () =>
    (pedido ??= cargar().then(
      (c) => (listo = c),
      (e) => {
        // A failed fetch (offline) is asked again next time.
        pedido = null
        throw e
      },
    ))
  const Perezoso = lazy(() => precargar().then((c) => ({ default: c })))
  function Diferido(props: P) {
    return createElement((listo ?? Perezoso) as ComponentType<P>, props)
  }
  Diferido.precargar = precargar
  return Diferido
}
