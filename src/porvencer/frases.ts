import { fraseDeRegla } from '../recurrentes/patron'
import type { Regla } from './reglas'

/**
 * Each rule's sentence, short: «Día 3 de cada mes». The reminder hour most
 * rules share is said once above the list, not on every row.
 */
export function frasesDeReglas(reglas: Regla[]) {
  const hora = / a las (.+)$/
  const largas = [...reglas]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map((regla) => ({
      regla,
      larga: fraseDeRegla({
        frecuencia: regla.frecuencia,
        diaDelMes: regla.diaDelMes,
        dias: regla.dias ?? null,
        semanaDelMes: regla.semanaDelMes ?? null,
        proximaFecha: regla.proximaFecha,
        horaAviso: regla.horaAviso ?? null,
      }),
    }))
  const cuantas = new Map<string, number>()
  for (const { larga } of largas) {
    const h = hora.exec(larga)?.[1]
    if (h) cuantas.set(h, (cuantas.get(h) ?? 0) + 1)
  }
  const comun = [...cuantas].sort((a, b) => b[1] - a[1])[0]
  const comunHora = comun && comun[1] > 1 ? comun[0] : null
  const filas = largas.map(({ regla, larga }) => {
    let f = comunHora && larga.endsWith(` a las ${comunHora}`) ? larga.slice(0, -` a las ${comunHora}`.length).replace(/,$/, '') : larga
    f = f.replace(/^Se repite /, '')
    return { regla, frase: f.charAt(0).toUpperCase() + f.slice(1) }
  })
  return { filas, hora: comunHora, todas: comunHora !== null && comun[1] === largas.length }
}
