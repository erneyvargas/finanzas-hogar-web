import { DayPicker, labelDayButton } from 'react-day-picker'
import { es } from 'react-day-picker/locale'
import 'react-day-picker/style.css'
import { festivoDe } from '../core/festivos'

/** `YYYY-MM-DD` as a local date, and back. */
const aFecha = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(a, m - 1, d)
}
const aDia = (f: Date) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`

/** Colombian holidays, marked on the calendar and named in each day's label. */
const esFestivo = (f: Date) => festivoDe(aDia(f)) !== undefined
const etiquetaDelDia: typeof labelDayButton = (fecha, modificadores, opciones, lib) => {
  const delIdioma = es.labels?.labelDayButton
  const base = (typeof delIdioma === 'function' ? delIdioma : labelDayButton)(fecha, modificadores, opciones, lib)
  const festivo = festivoDe(aDia(fecha))
  return festivo ? `${base}, festivo: ${festivo}` : base
}

/** The month calendar of the date field: react-day-picker, in Spanish, Monday first. */
export function Calendario({ dia, hoy, alElegir }: { dia: string; hoy: string; alElegir: (dia: string | null) => void }) {
  return (
    <DayPicker
      mode="single"
      locale={es}
      weekStartsOn={1}
      required
      selected={aFecha(dia)}
      defaultMonth={aFecha(dia)}
      today={aFecha(hoy)}
      modifiers={{ festivo: esFestivo }}
      modifiersClassNames={{ festivo: 'festivo' }}
      labels={{ labelDayButton: etiquetaDelDia }}
      autoFocus
      onSelect={(f) => alElegir(f ? aDia(f) : null)}
    />
  )
}
