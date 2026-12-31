import type { StatePlayerRanking, StateSnapshot, SupremacyMode, SupremacyPlan, TerritoryBoundary } from '../../types'
import { CAPITAL, CAPITAL_BLOCKED, TURRETS, fixedBuildingFootprint, validateTowerPosition, type MapPoint } from './mapGeometry'
import { ACTIVE_MAP_SEASON } from './mapSeasons'
import { territoryAllianceColor } from './territoryEconomy'

const footprints = [CAPITAL_BLOCKED, ...TURRETS.map(fixedBuildingFootprint)]
export const defenseZone = {
  minX: Math.min(...footprints.map(r => r.minX)), maxX: Math.max(...footprints.map(r => r.maxX)),
  minY: Math.min(...footprints.map(r => r.minY)), maxY: Math.max(...footprints.map(r => r.maxY)),
}

const distance = (a: MapPoint, b: MapPoint) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const groupKey = (player: StatePlayerRanking) =>
  (player.allianceTag?.trim() || player.allianceName?.trim() || '').toLowerCase() || player.uid

// Each ring adds a full 3×3 tower width on all four sides.
function defenseSlots(count: number) {
  const slots: MapPoint[] = []
  for (let ring = 0; slots.length < count; ring++) {
    const left = defenseZone.minX - 2 - ring * 3
    const right = defenseZone.maxX + 2 + ring * 3
    const bottom = defenseZone.minY - 2 - ring * 3
    const top = bottom + Math.ceil((defenseZone.maxY + 2 + ring * 3 - bottom) / 3) * 3
    const add = (x: number, y: number) => {
      if (!validateTowerPosition(x, y, [], undefined, ACTIVE_MAP_SEASON.structures)) slots.push({ x, y })
    }
    for (let x = left; x <= right; x += 3) {
      add(x, bottom)
      add(x, top)
    }
    for (let y = bottom + 3; y < top; y += 3) {
      add(left, y)
      add(right, y)
    }
  }
  return slots.sort((a, b) => distance(a, CAPITAL) - distance(b, CAPITAL) || a.y - b.y || a.x - b.x)
}

export function generateDefense(snapshot: StateSnapshot, mode: SupremacyMode, boundaries: TerritoryBoundary[]): SupremacyPlan {
  const ranked = snapshot.playerRanking.filter(p => p.uid && p.power > 0)
    .sort((a, b) => b.power - a.power || a.rank - b.rank || a.uid.localeCompare(b.uid))
  const seen = new Set<string>()
  const players = ranked.filter(player => {
    if (seen.has(player.uid)) return false
    seen.add(player.uid)
    return true
  })
  const slots = defenseSlots(players.length)
  const groups = new Map<string, StatePlayerRanking[]>()
  for (const player of players) {
    const key = groupKey(player)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(player)
  }
  const owners = new Map(boundaries.flatMap(b => b.owner ? [[b.owner.tag.toLowerCase(), b.owner.color] as const] : []))
  const towers: SupremacyPlan['towers'] = []
  const place = (player: StatePlayerRanking, index: number) => {
    const point = slots.splice(index, 1)[0]
    const key = groupKey(player)
    towers.push({
      ...point, id: player.uid, name: player.name, tag: player.allianceTag?.trim() || '', power: player.power, rank: player.rank,
      color: owners.get(key) ?? territoryAllianceColor(key), createdAt: snapshot.capturedAt, updatedAt: snapshot.capturedAt,
    })
    return point
  }
  if (mode === 'power') {
    for (const player of players) place(player, 0)
  } else {
    for (const group of [...groups.values()].sort((a, b) => b.length - a.length)) {
      const cluster: MapPoint[] = []
      for (const player of group) {
        let closest = 0
        let best = Infinity
        for (const [index, slot] of slots.entries()) {
          const gap = cluster.reduce((min, point) => Math.min(min, distance(slot, point)), Infinity)
          if (gap < best) {
            closest = index
            best = gap
          }
        }
        cluster.push(place(player, closest))
      }
    }
  }
  return { id: mode, capturedAt: snapshot.capturedAt, towers }
}

