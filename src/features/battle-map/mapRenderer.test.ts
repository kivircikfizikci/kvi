import { describe, expect, it } from 'vitest'
import { simplifyBoundaryLoop } from './mapRenderer'

const staircase = [
  { x: .5, y: .5 }, { x: 3.5, y: .5 }, { x: 3.5, y: 1.5 },
  { x: 4.5, y: 1.5 }, { x: 4.5, y: 2.5 }, { x: 5.5, y: 2.5 },
  { x: 5.5, y: 5.5 }, { x: .5, y: 5.5 },
]

describe('territory boundary zoom geometry', () => {
  it('keeps exact coordinate-cell corners at close zoom', () => {
    expect(simplifyBoundaryLoop(staircase, 0)).toEqual(staircase)
  })

  it('reduces distant coordinate steps to a small smooth contour', () => {
    const result = simplifyBoundaryLoop(staircase, 1.5)
    expect(result.length).toBeLessThan(staircase.length)
    expect(result.length).toBeGreaterThanOrEqual(5)
  })
})
