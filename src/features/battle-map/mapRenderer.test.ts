import { describe, expect, it } from 'vitest'
import { coarsenBoundaryLoop } from './mapRenderer'

const staircase = [
  { x: .5, y: .5 }, { x: 3.5, y: .5 }, { x: 3.5, y: 1.5 },
  { x: 4.5, y: 1.5 }, { x: 4.5, y: 2.5 }, { x: 5.5, y: 2.5 },
  { x: 5.5, y: 5.5 }, { x: .5, y: 5.5 },
]

describe('territory boundary zoom geometry', () => {
  it('keeps exact coordinate-cell corners at close zoom', () => {
    expect(coarsenBoundaryLoop(staircase, 1, .5)).toEqual(staircase)
  })

  it('groups distant steps without turning the outline into diagonal segments', () => {
    const result = coarsenBoundaryLoop(staircase, 2, .5)
    expect(result.length).toBeLessThan(staircase.length)
    for (const [index, point] of result.entries()) {
      const next = result[(index + 1) % result.length]
      expect(point.x === next.x || point.y === next.y).toBe(true)
    }
  })
})
