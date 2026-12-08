import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { filtroDeBusqueda, firmarFotos } from './fuente'

describe('filtroDeBusqueda', () => {
  it('looks in the merchant and the note, and in the accounts and categories given', () => {
    expect(filtroDeBusqueda({ texto: 'éxito', cuentaIds: ['a1'], categoriaIds: ['c1', 'c2'] })).toBe(
      'merchant_name.ilike.%éxito%,note.ilike.%éxito%,account_id.in.(a1),category_id.in.(c1,c2)',
    )
  })

  it('drops what would break the filter, and gives null when nothing is left', () => {
    expect(filtroDeBusqueda({ texto: 'a,b (c)*', cuentaIds: [], categoriaIds: [] })).toBe(
      'merchant_name.ilike.%a b c%,note.ilike.%a b c%',
    )
    expect(filtroDeBusqueda({ texto: ' ,() ', cuentaIds: [], categoriaIds: [] })).toBeNull()
  })
})

describe('firmarFotos', () => {
  const conFirmas = (respuesta: unknown) =>
    ({ storage: { from: () => ({ createSignedUrls: async () => respuesta }) } }) as unknown as SupabaseClient

  it('keeps the links it signs, and offline (an error, not a throw) gives the kept ones', async () => {
    localStorage.removeItem('fotos-firmadas')
    const enLinea = await firmarFotos(conFirmas({ data: [{ path: 'a.jpg', signedUrl: 'https://x/a.jpg?token=1', error: null }], error: null }), ['a.jpg'])
    expect(enLinea.get('a.jpg')).toBe('https://x/a.jpg?token=1')

    const sinRed = await firmarFotos(conFirmas({ data: null, error: new Error('Failed to fetch') }), ['a.jpg', 'b.jpg'])
    expect(sinRed.get('a.jpg')).toBe('https://x/a.jpg?token=1')
    expect(sinRed.has('b.jpg')).toBe(false)
  })
})
