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

export function upsertTerritoryBoundary(boundaries: TerritoryBoundary[], boundary: TerritoryBoundary) {
  return [...boundaries.filter(item => item.territoryId !== boundary.territoryId), boundary]
}
