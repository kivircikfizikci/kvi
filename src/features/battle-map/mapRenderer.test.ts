import { describe, expect, it } from 'vitest'
import { boundaryRunLoops, boundaryZoomStyle, computeBoundaryAnchors, SMOOTH_BOUNDARY_SPACING, smoothBoundaryLoop } from './mapRenderer'
import { cellsToRuns } from './territoryBoundaries'
import type { TerritoryBoundary } from '../../types'

const staircase = [
  { x: .5, y: .5 }, { x: 3.5, y: .5 }, { x: 3.5, y: 1.5 },
  { x: 4.5, y: 1.5 }, { x: 4.5, y: 2.5 }, { x: 5.5, y: 2.5 },
  { x: 5.5, y: 5.5 }, { x: .5, y: 5.5 },
]
const pointKey = (point: { x: number; y: number }) => `${point.x},${point.y}`
const centeredBoundary = (territoryId: string, runs: TerritoryBoundary['runs']): TerritoryBoundary =>
  ({ territoryId, runs, cellSize: 1, cellAnchor: 'center', updatedAt: '' })

describe('territory boundary zoom styling', () => {
  it('smooth borders below 10% zoom and exact borders from 10%', () => {
    expect([.008, .05, .099].map(boundaryZoomStyle)).toEqual(['smooth', 'smooth', 'smooth'])
    expect([.1, .15, .4, 1].map(boundaryZoomStyle)).toEqual(['exact', 'exact', 'exact', 'exact'])
  })

  it('resamples a staircase into evenly spaced points instead of flattening its curve', () => {
    const result = smoothBoundaryLoop(staircase, new Set())
    expect(result.length).toBeGreaterThanOrEqual(3)
    const tooLong = result.some((point, index) => {
      const next = result[(index + 1) % result.length]
      return Math.hypot(next.x - point.x, next.y - point.y) > SMOOTH_BOUNDARY_SPACING + 1e-6
    })
    expect(tooLong).toBe(false)
  })

  it('always keeps junction anchors unchanged', () => {
    const anchors = new Set([pointKey(staircase[0]), pointKey(staircase[6])])
    const result = smoothBoundaryLoop(staircase, anchors)
    expect(result).toContainEqual(staircase[0])
    expect(result).toContainEqual(staircase[6])
  })

  it('samples a shared border identically from both territories', () => {
    const shared = [
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 2 },
      { x: 3, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 5 }, { x: 6, y: 5 },
      { x: 6, y: 6 }, { x: 7, y: 6 }, { x: 7, y: 7 }, { x: 8, y: 7 }, { x: 8, y: 8 },
    ]
    const sharedKeys = new Set(shared.map(pointKey))
    const anchors = new Set([pointKey(shared[0]), pointKey(shared[shared.length - 1])])
    const sideA = [...shared, { x: 10, y: 8 }, { x: 10, y: -2 }, { x: 0, y: -2 }]
    const sideB = [...shared].reverse().concat([{ x: -2, y: 0 }, { x: -2, y: 10 }, { x: 8, y: 10 }])
    const keptA = smoothBoundaryLoop(sideA, anchors).filter(point => sharedKeys.has(pointKey(point))).map(pointKey).sort()
    const keptB = smoothBoundaryLoop(sideB, anchors).filter(point => sharedKeys.has(pointKey(point))).map(pointKey).sort()
    expect(keptA).toEqual(keptB)
    expect(keptA).toContain(pointKey(shared[0]))
    expect(keptA).toContain(pointKey(shared[shared.length - 1]))
  })
})

describe('territory boundary junctions', () => {
  it('locks points where three territories meet', () => {
    const anchors = computeBoundaryAnchors([
      centeredBoundary('a', [{ y: 0, x1: 0, x2: 1 }]),
      centeredBoundary('b', [{ y: 0, x1: 2, x2: 3 }]),
      centeredBoundary('c', [{ y: 1, x1: 0, x2: 3 }]),
    ])
    expect(anchors.points.has('1.5,0.5')).toBe(true)
  })

  it('locks points on the map edges', () => {
    const anchors = computeBoundaryAnchors([centeredBoundary('a', [{ y: 999, x1: 0, x2: 2 }])])
    expect([...anchors.points].some(key => key.includes('999.5'))).toBe(true)
  })

  it('emits the same samples for both sides of every shared border', () => {
    const rectangleCells = (x0: number, x1: number, y0: number, y1: number) => {
      const cells: { x: number; y: number }[] = []
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.push({ x, y })
      return cells
    }
    const regions = [
      rectangleCells(10, 14, 10, 14),
      rectangleCells(15, 19, 10, 14),
      rectangleCells(10, 19, 15, 19),
    ]
    const boundaries = regions.map((cells, index) =>
      centeredBoundary(['a', 'b', 'c'][index], cellsToRuns(cells, 1)),
    )
    const anchors = computeBoundaryAnchors(boundaries)
    const loops = boundaries.map(boundary =>
      boundaryRunLoops(boundary.runs!, 1, true, 'smooth', anchors).flat(),
    )
    const border = (loop: typeof loops[number], keep: (point: typeof loop[number]) => boolean) =>
      loop.filter(keep).map(pointKey).sort()

    const leftOfJunction = border(loops[0], point => point.y === 14.5 && point.x <= 14.5)
    const topOfJunction = border(loops[2], point => point.y === 14.5 && point.x <= 14.5)
    expect(leftOfJunction.length).toBeGreaterThan(1)
    expect(topOfJunction).toEqual(leftOfJunction)

    const verticalA = border(loops[0], point => point.x === 14.5)
    const verticalB = border(loops[1], point => point.x === 14.5)
    expect(verticalA.length).toBeGreaterThan(1)
    expect(verticalB).toEqual(verticalA)
  })
})
