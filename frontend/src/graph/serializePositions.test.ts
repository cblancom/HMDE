import { describe, expect, it } from 'vitest'

import { serializePositions } from './serializePositions'

describe('serializePositions', () => {
  it('keeps the settled coordinates and rounds them', () => {
    const result = serializePositions([
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 1234.567, y: -89.114 },
    ])

    expect(result.a).toEqual([0, 0])
    expect(result.b).toEqual([1234.57, -89.11])
  })

  it('returns an empty record for no positions', () => {
    expect(serializePositions([])).toEqual({})
  })
})
