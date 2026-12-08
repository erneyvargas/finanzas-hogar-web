import { describe, expect, it } from 'vitest'
import { filtroDeBusqueda } from './fuente'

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
