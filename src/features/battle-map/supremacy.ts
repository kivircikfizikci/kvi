import type { StatePlayerRanking, StateSnapshot, SupremacyMode, SupremacyPlan } from '../../types'
import { CAPITAL, CAPITAL_BLOCKED, TURRETS, fixedBuildingFootprint, overlaps, validateTowerPosition, type MapPoint } from './mapGeometry'
import { ACTIVE_MAP_SEASON } from './mapSeasons'
import { territoryAllianceColor } from './territoryEconomy'

const footprints = [CAPITAL_BLOCKED, ...TURRETS.map(fixedBuildingFootprint)]
export const defenseZone = {
  minX: Math.min(...footprints.map(r => r.minX)), maxX: Math.max(...footprints.map(r => r.maxX)),
  minY: Math.min(...footprints.map(r => r.minY)), maxY: Math.max(...footprints.map(r => r.maxY)),
}

const distance = (a: MapPoint, b: MapPoint) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const alliance = (player: StatePlayerRanking) => player.allianceTag?.trim() || player.allianceName?.trim() || ''
export const eligibleDefenders = (snapshot: StateSnapshot) =>
  snapshot.playerRanking.filter(p => p.uid && p.power > 0 && alliance(p))

export function defenseSide(point: MapPoint) {
  const x = point.x - CAPITAL.x, y = point.y - CAPITAL.y
  if (Math.abs(y) >= Math.abs(x)) return y > 0 ? 'Top' : 'Bottom'
  return x > 0 ? 'Right' : 'Left'
}

type Side = ReturnType<typeof defenseSide>
const sides: Side[] = ['Top', 'Bottom', 'Right', 'Left']

function canPlace(point: MapPoint, towers: SupremacyPlan['towers'], ignoreId?: string) {
  const { x, y } = point
  return !overlaps({ minX: x - 1, maxX: x + 1, minY: y - 1, maxY: y + 1 }, defenseZone) &&
    !validateTowerPosition(x, y, towers, ignoreId, ACTIVE_MAP_SEASON.structures)
}

export function moveDefender(plan: SupremacyPlan, id: string, point: MapPoint) {
  const source = plan.towers.find(t => t.id === id)
  if (!source) return
  const target = plan.towers.find(t => Math.abs(t.x - point.x) <= 1 && Math.abs(t.y - point.y) <= 1)
  if (target?.id === id) return plan
  if (target) {
    return { ...plan, towers: plan.towers.map(t => {
      if (t.id === id) return { ...t, x: target.x, y: target.y }
      if (t.id === target.id) return { ...t, x: source.x, y: source.y }
      return t
    }) }
  }
  if (!canPlace(point, plan.towers, id)) return
  return { ...plan, towers: plan.towers.map(t => t.id === id ? { ...t, ...point } : t) }
}

// Each ring adds a full 3×3 tower width on all four sides.
function defenseSlots(count: number, side?: Side) {
  const slots: MapPoint[] = []
  for (let ring = 0; slots.length < count; ring++) {
    const left = defenseZone.minX - 2 - ring * 3
    const right = defenseZone.maxX + 2 + ring * 3
    const bottom = defenseZone.minY - 2 - ring * 3
    const top = bottom + Math.ceil((defenseZone.maxY + 2 + ring * 3 - bottom) / 3) * 3
    const add = (x: number, y: number) => {
      const point = { x, y }
      if ((!side || defenseSide(point) === side) && canPlace(point, [])) slots.push(point)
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

export function generateDefense(snapshot: StateSnapshot, mode: SupremacyMode): SupremacyPlan {
  const ranked = eligibleDefenders(snapshot)
    .sort((a, b) => b.power - a.power || a.rank - b.rank || a.uid.localeCompare(b.uid))
  const seen = new Set<string>()
  const players = ranked.filter(player => {
    if (seen.has(player.uid)) return false
    seen.add(player.uid)
    return true
  })
  const groups = new Map<string, StatePlayerRanking[]>()
  for (const player of players) {
    const key = alliance(player).toLowerCase()
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(player)
  }
  const towers: SupremacyPlan['towers'] = []
  const place = (player: StatePlayerRanking, point: MapPoint) => {
    const tag = alliance(player)
    towers.push({
      ...point, id: player.uid, name: player.name, tag, power: player.power, rank: player.rank,
      color: territoryAllianceColor(tag.toLowerCase()), createdAt: snapshot.capturedAt, updatedAt: snapshot.capturedAt,
    })
    return point
  }
  if (mode === 'power') {
    const slots = defenseSlots(players.length)
    players.forEach((player, i) => place(player, slots[i]))
  } else {
    const sectors = sides.map(side => ({ side: side as Side, count: 0, groups: [] as StatePlayerRanking[][] }))
    for (const group of [...groups.values()].sort((a, b) => b.length - a.length)) {
      const sector = sectors.reduce((a, b) => a.count <= b.count ? a : b)
      sector.groups.push(group)
      sector.count += group.length
    }
    for (const sector of sectors) {
      const slots = defenseSlots(sector.count, sector.side)
      for (const group of sector.groups) {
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
          cluster.push(place(player, slots.splice(closest, 1)[0]))
        }
      }
    }
  }
  return { id: mode, capturedAt: snapshot.capturedAt, towers }
}

