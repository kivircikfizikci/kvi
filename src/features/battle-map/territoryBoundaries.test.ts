import { describe, expect, it } from 'vitest'
import { boundaryCellForPoint, cellsAreConnected, cellsToRuns, centeredCellBounds, paintBoundaryCell, paintBoundaryCells, paintBoundaryPath, pointInPolygon, polygonSelfIntersects, polygonToBoundaryCells, rectangleBoundaryCells, runsToCells, upsertTerritoryBoundary, validateTerritoryBoundary, validateTerritoryCells } from './territoryBoundaries'

const territory = { id: 'territory-1-10-10', name: 'Village', level: 1 as const, x: 10, y: 10 }
const square = [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }, { x: 5, y: 15 }]

describe('territory boundaries', () => {
  it('detects points inside a polygon and validates the owning building', () => {
    expect(pointInPolygon(territory, square)).toBe(true)
    expect(validateTerritoryBoundary(territory, square)).toBeNull()
  })
  it('rejects a boundary that excludes its building or crosses itself', () => {
    expect(validateTerritoryBoundary(territory, square.map(point => ({ x: point.x + 20, y: point.y })))).toMatch(/inside/)
    expect(polygonSelfIntersects([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }])).toBe(true)
  })
  it('replaces only the matching territory boundary', () => {
    const old = { territoryId: 'a', points: square, updatedAt: 'old' }
    const next = { territoryId: 'a', points: square.slice(0, 3), updatedAt: 'new' }
    expect(upsertTerritoryBoundary([old, { ...old, territoryId: 'b' }], next)).toEqual([
      { ...old, territoryId: 'b' }, next,
    ])
  })
  it('snaps, paints and validates coordinate cells', () => {
    expect(boundaryCellForPoint({ x: 19, y: 21 }, 10)).toEqual({ x: 20, y: 20 })
    expect(centeredCellBounds({ x: 551, y: 544 }, 1)).toEqual({ minX: 550.5, maxX: 551.5, minY: 543.5, maxY: 544.5 })
    const cells = paintBoundaryCell([], { x: 10, y: 10 }, 'add')
    expect(paintBoundaryCell(cells, { x: 10, y: 10 }, 'add')).toEqual(cells)
    expect(paintBoundaryCell(cells, { x: 10, y: 10 }, 'remove')).toEqual([])
    expect(paintBoundaryPath([], { x: 0, y: 0 }, { x: 30, y: 0 }, 10, 'add')).toHaveLength(4)
    expect(rectangleBoundaryCells({ x: 0, y: 0 }, { x: 20, y: 10 }, 10)).toHaveLength(6)
    expect(paintBoundaryCells([], [{ x: 0, y: 0 }, { x: 1, y: 0 }], 'add')).toHaveLength(2)
    const compressed = cellsToRuns([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0 }])
    expect(compressed).toEqual([{ y: 0, x1: 0, x2: 1 }, { y: 0, x1: 3, x2: 3 }])
    expect(runsToCells(compressed)).toHaveLength(3)
    const connected = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
    expect(cellsAreConnected(connected, 10)).toBe(true)
    expect(cellsAreConnected([...connected, { x: 50, y: 50 }], 10)).toBe(false)
    expect(validateTerritoryCells(territory, [{ x: 10, y: 10 }], 10)).toBeNull()
    expect(polygonToBoundaryCells(square, 5)).toContainEqual({ x: 10, y: 10 })
  })
})
