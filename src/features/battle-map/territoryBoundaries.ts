import type { TerritoryBoundary } from '../../types'
import type { MapPoint, TerritoryPoint } from './mapGeometry'

export function pointInPolygon(point: MapPoint, polygon: MapPoint[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    const crosses = (a.y > point.y) !== (b.y > point.y) &&
      point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x
    if (crosses) inside = !inside
  }
  return inside
}

function orientation(a: MapPoint, b: MapPoint, c: MapPoint) {
  return Math.sign((b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y))
}

function intersects(a: MapPoint, b: MapPoint, c: MapPoint, d: MapPoint) {
  return orientation(a, b, c) !== orientation(a, b, d) && orientation(c, d, a) !== orientation(c, d, b)
}

export function polygonSelfIntersects(points: MapPoint[]) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    for (let j = i + 1; j < points.length; j++) {
      if (j === i || j === (i + 1) % points.length || (j + 1) % points.length === i) continue
      if (intersects(a, b, points[j], points[(j + 1) % points.length])) return true
    }
  }
  return false
}

export function validateTerritoryBoundary(territory: TerritoryPoint, points: MapPoint[]) {
  if (points.length < 3) return 'Add at least three boundary points.'
  if (new Set(points.map(point => `${point.x},${point.y}`)).size !== points.length)
    return 'Boundary points must use unique coordinates.'
  if (polygonSelfIntersects(points)) return 'Boundary lines cannot cross each other.'
  if (!pointInPolygon(territory, points)) return 'The selected territory building must stay inside its boundary.'
  return null
}

export function boundaryCellForPoint(point: MapPoint, cellSize: number) {
  return {
    x: Math.max(0, Math.min(999, Math.round(point.x / cellSize) * cellSize)),
    y: Math.max(0, Math.min(999, Math.round(point.y / cellSize) * cellSize)),
  }
}

export function centeredCellBounds(cell: MapPoint, cellSize: number) {
  const half = cellSize / 2
  return { minX: cell.x - half, maxX: cell.x + half, minY: cell.y - half, maxY: cell.y + half }
}

export function paintBoundaryCell(cells: MapPoint[], cell: MapPoint, action: 'add' | 'remove') {
  const key = `${cell.x},${cell.y}`
  if (action === 'remove') return cells.filter(item => `${item.x},${item.y}` !== key)
  return cells.some(item => `${item.x},${item.y}` === key) ? cells : [...cells, cell]
}

export function paintBoundaryCells(cells: MapPoint[], painted: MapPoint[], action: 'add' | 'remove') {
  const paintedKeys = new Set(painted.map(cell => `${cell.x},${cell.y}`))
  if (action === 'remove') return cells.filter(cell => !paintedKeys.has(`${cell.x},${cell.y}`))
  const existing = new Set(cells.map(cell => `${cell.x},${cell.y}`))
  return [...cells, ...painted.filter(cell => !existing.has(`${cell.x},${cell.y}`))]
}

export function paintBoundaryPath(cells: MapPoint[], from: MapPoint, to: MapPoint, cellSize: number, action: 'add' | 'remove') {
  let x0 = Math.round(from.x / cellSize), y0 = Math.round(from.y / cellSize)
  const x1 = Math.round(to.x / cellSize), y1 = Math.round(to.y / cellSize)
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1
  let error = dx + dy, next = cells
  while (true) {
    next = paintBoundaryCell(next, { x: x0 * cellSize, y: y0 * cellSize }, action)
    if (x0 === x1 && y0 === y1) break
    const twice = 2 * error
    if (twice >= dy) { error += dy; x0 += sx }
    if (twice <= dx) { error += dx; y0 += sy }
  }
  return next
}

export function rectangleBoundaryCells(from: MapPoint, to: MapPoint, cellSize: number) {
  const minX = Math.min(from.x, to.x), maxX = Math.max(from.x, to.x)
  const minY = Math.min(from.y, to.y), maxY = Math.max(from.y, to.y)
  const cells: MapPoint[] = []
  for (let x = minX; x <= maxX; x += cellSize) for (let y = minY; y <= maxY; y += cellSize) cells.push({ x, y })
  return cells
}

export function cellsToRuns(cells: MapPoint[], cellSize = 1) {
  const byY = new Map<number, number[]>()
  for (const cell of cells) byY.set(cell.y, [...(byY.get(cell.y) ?? []), cell.x])
  const runs: { y: number; x1: number; x2: number }[] = []
  for (const [y, rawX] of [...byY].sort((a, b) => a[0] - b[0])) {
    const xs = [...new Set(rawX)].sort((a, b) => a - b)
    let x1 = xs[0], x2 = xs[0]
    for (const x of xs.slice(1)) {
      if (x === x2 + cellSize) x2 = x
      else { runs.push({ y, x1, x2 }); x1 = x2 = x }
    }
    if (x1 != null) runs.push({ y, x1, x2 })
  }
  return runs
}

export function runsToCells(runs: { y: number; x1: number; x2: number }[], cellSize = 1) {
  const cells: MapPoint[] = []
  for (const run of runs) for (let x = run.x1; x <= run.x2; x += cellSize) cells.push({ x, y: run.y })
  return cells
}

export function cellsAreConnected(cells: MapPoint[], cellSize: number) {
  if (!cells.length) return false
  const keys = new Set(cells.map(cell => `${cell.x},${cell.y}`))
  const visited = new Set<string>()
  const pending = [cells[0]]
  while (pending.length) {
    const cell = pending.pop()!
    const key = `${cell.x},${cell.y}`
    if (visited.has(key)) continue
    visited.add(key)
    for (const neighbor of [
      { x: cell.x - cellSize, y: cell.y }, { x: cell.x + cellSize, y: cell.y },
      { x: cell.x, y: cell.y - cellSize }, { x: cell.x, y: cell.y + cellSize },
    ]) if (keys.has(`${neighbor.x},${neighbor.y}`)) pending.push(neighbor)
  }
  return visited.size === cells.length
}

export function validateTerritoryCells(territory: TerritoryPoint, cells: MapPoint[], cellSize: number) {
  if (!cells.length) return 'Select at least one map cell.'
  const half = cellSize / 2
  if (!cells.some(cell => territory.x >= cell.x - half && territory.x < cell.x + half && territory.y >= cell.y - half && territory.y < cell.y + half))
    return 'The selected cells must include the territory building.'
  if (!cellsAreConnected(cells, cellSize)) return 'Selected cells must form one connected region.'
  return null
}

export function polygonToBoundaryCells(points: MapPoint[], cellSize: number) {
  if (points.length < 3) return []
  const minX = Math.max(0, Math.ceil(Math.min(...points.map(point => point.x)) / cellSize) * cellSize)
  const maxX = Math.min(999, Math.floor(Math.max(...points.map(point => point.x)) / cellSize) * cellSize)
  const minY = Math.max(0, Math.ceil(Math.min(...points.map(point => point.y)) / cellSize) * cellSize)
  const maxY = Math.min(999, Math.floor(Math.max(...points.map(point => point.y)) / cellSize) * cellSize)
  const cells: MapPoint[] = []
  for (let x = minX; x <= maxX; x += cellSize) for (let y = minY; y <= maxY; y += cellSize)
    if (pointInPolygon({ x, y }, points)) cells.push({ x, y })
  return cells
}

export function upsertTerritoryBoundary(boundaries: TerritoryBoundary[], boundary: TerritoryBoundary) {
  return [...boundaries.filter(item => item.territoryId !== boundary.territoryId), boundary]
}
