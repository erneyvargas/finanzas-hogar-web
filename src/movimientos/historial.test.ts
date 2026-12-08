import { describe, expect, it } from 'vitest'
import { historialDeTextos, sugerir, type TextoUsado } from './historial'
import { habitos, montoHabitual } from './historial'

const u = (comercio: string | null, nota: string | null, categoriaId: string | null, fecha: string): TextoUsado => ({
  comercio,
  nota,
  categoriaId,
  fecha,
})

const usados = [
  u('Jardín Infantil', 'Pensión jardín', 'educacion', '2026-10-01T10:00:00Z'),
  u('Jardin infantil', 'Pensión jardín', 'educacion', '2026-10-15T10:00:00Z'),
  u('Juan Valdez', 'Café', 'cafe', '2026-10-20T10:00:00Z'),
  u('Juan Valdez', 'Café con Karen', 'cafe', '2026-10-21T10:00:00Z'),
  u('Juan Valdez', null, 'cafe', '2026-10-22T10:00:00Z'),
  u('Tienda Don Jacinto', null, 'mercado', '2026-10-23T10:00:00Z'),
]

describe('suggestions from the household history', () => {
  const h = historialDeTextos(usados)

  it('matches the start of any word, ignoring case and accents, the most used first', () => {
    expect(sugerir(h.comercios, 'ja')).toEqual(['Jardin infantil', 'Tienda Don Jacinto'])
    expect(sugerir(h.comercios, 'J')).toEqual(['Juan Valdez', 'Jardin infantil', 'Tienda Don Jacinto'])
    expect(sugerir(h.notas, 'jar')).toEqual(['Pensión jardín'])
  })

  it('shows the most recent spelling and never what is already typed whole', () => {
    expect(sugerir(h.comercios, 'jardin infantil')).toEqual([])
    expect(sugerir(h.comercios, 'infan')).toEqual(['Jardin infantil'])
  })

  it('puts first what was used with the chosen category', () => {
    expect(sugerir(h.comercios, 'j', 'mercado')[0]).toBe('Tienda Don Jacinto')
  })

  it('suggests nothing for a blank text, and at most five', () => {
    expect(sugerir(h.comercios, '   ')).toEqual([])
    const muchos = historialDeTextos(Array.from({ length: 8 }, (_, i) => u(`Tienda ${i}`, null, null, '2026-10-01T00:00:00Z')))
    expect(sugerir(muchos.comercios, 'tien')).toHaveLength(5)
  })
})

describe('habits and usual amounts', () => {
  const u = (comercio: string, monto: number, fecha: string, cuentaId = 'nequi', categoriaId = 'taxi') => ({
    tipo: 'expense' as const, comercio, nota: null, categoriaId, cuentaId, monto, fecha,
  })
  const usados = [
    u('Uber', 12000, '2026-10-01'),
    u('uber', 12000, '2026-10-05'),
    u('Uber ', 15000, '2026-10-09'),
    u('Netflix', 44900, '2026-09-01', 'tc', 'streaming'),
    u('Netflix', 44900, '2026-10-01', 'tc', 'streaming'),
    u('Netflix', 44900, '2026-11-01', 'tc', 'streaming'),
    u('Netflix', 44900, '2026-11-02', 'tc', 'streaming'),
    u('D1', 30000, '2026-10-02', 'efe', 'mercado'),
    u('D1', 41000, '2026-10-12', 'efe', 'mercado'),
    u('D1', 52000, '2026-10-22', 'efe', 'mercado'),
    u('Carulla', 80000, '2026-10-22', 'efe', 'mercado'),
  ]

  it('groups merchant, category and account used 3 or more times, most used first; the latest spelling shows', () => {
    expect(habitos(usados)).toEqual([
      { comercio: 'Netflix', categoriaId: 'streaming', cuentaId: 'tc', monto: 44900, usos: 4 },
      // A tie goes to the most recent.
      { comercio: 'D1', categoriaId: 'mercado', cuentaId: 'efe', monto: null, usos: 3 },
      { comercio: 'Uber', categoriaId: 'taxi', cuentaId: 'nequi', monto: 12000, usos: 3 },
    ])
  })

  it('offers an amount only when it repeats', () => {
    expect(montoHabitual(usados, 'NETFLIX')).toBe(44900)
    expect(montoHabitual(usados, 'D1')).toBeNull()
    expect(montoHabitual(usados, 'Carulla')).toBeNull()
    expect(montoHabitual(usados, '')).toBeNull()
  })
})
