import type { StatePlayerRanking, StateSnapshot, SupremacyMode, SupremacyPlan } from '../../types'
import { CAPITAL, CAPITAL_BLOCKED, validateTowerPosition, type MapPoint } from './mapGeometry'
import { ACTIVE_MAP_SEASON } from './mapSeasons'
import { territoryAllianceColor } from './territoryEconomy'

export const defenseZone = CAPITAL_BLOCKED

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
  return !validateTowerPosition(x, y, towers, ignoreId, ACTIVE_MAP_SEASON.structures)
}

export function repairDefense(plan: SupremacyPlan): SupremacyPlan {
  const placed = plan.towers.filter(t => canPlace(t, []))
  if (placed.length === plan.towers.length) return plan
  const towers = plan.towers.map(t => {
    if (canPlace(t, [])) return t
    // Keep existing legal positions fixed and search outward from the old center.
    for (let radius = 1; radius <= 999; radius++) {
      const candidates: MapPoint[] = []
      for (let offset = -radius; offset <= radius; offset++) {
        candidates.push({ x: t.x + offset, y: t.y - radius }, { x: t.x + offset, y: t.y + radius })
        if (Math.abs(offset) < radius) {
          candidates.push({ x: t.x - radius, y: t.y + offset }, { x: t.x + radius, y: t.y + offset })
        }
      }
      const point = candidates.sort((a, b) => distance(a, t) - distance(b, t)).find(p => canPlace(p, placed))
      if (point) {
        const moved = { ...t, ...point }
        placed.push(moved)
        return moved
      }
    }
    throw new Error('No legal position for defender')
  })
  return { ...plan, towers }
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

// Leave one tile on each side of a tower center for its 3×3 footprint.
function defenseSlots(count: number, byAlliance: boolean) {
  const slots: MapPoint[] = []
  const add = (x: number, y: number) => {
    const point = { x, y }
    if (canPlace(point, [])) slots.push(point)
  }
  for (let y = defenseZone.minY + 2; y <= defenseZone.maxY - 2; y += 3) {
    add(defenseZone.minX - 2, y)
    add(defenseZone.maxX + 2, y)
  }
  for (let x = defenseZone.minX + 1; x <= defenseZone.maxX - 1; x += 3) add(x, defenseZone.maxY + 2)
  // The two bottom turrets leave a 13-cell gap, enough for four towers.
  for (let x = defenseZone.minX + 2; x <= defenseZone.maxX - 2; x += 3) add(x, defenseZone.minY - 2)
  const order = (a: MapPoint, b: MapPoint) => distance(a, CAPITAL) - distance(b, CAPITAL) || a.y - b.y || a.x - b.x
  if (!count) return []
  // Build a common set of non-overlapping positions before splitting by side.
  const candidates: MapPoint[] = []
  const radius = 15 + Math.ceil(Math.sqrt(count) * 4)
  for (let x = CAPITAL.x - radius; x <= CAPITAL.x + radius; x++) {
    for (let y = CAPITAL.y - radius; y <= CAPITAL.y + radius; y++) {
      const point = { x, y }
      if (canPlace(point, [])) candidates.push(point)
    }
  }
  const capacity = new Map<Side, number>()
  const record = (point: MapPoint) => {
    const side = defenseSide(point)
    capacity.set(side, (capacity.get(side) ?? 0) + 1)
  }
  slots.forEach(record)
  for (const point of candidates.sort(order)) {
    if (byAlliance ? sides.every(side => (capacity.get(side) ?? 0) >= count) : slots.length >= count) break
    if (slots.some(t => Math.abs(t.x - point.x) < 3 && Math.abs(t.y - point.y) < 3)) continue
    slots.push(point)
    record(point)
  }
  return slots.sort(order)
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
  const slots = defenseSlots(players.length, mode === 'alliance')
  if (mode === 'power') {
    players.forEach((player, i) => place(player, slots[i]))
  } else {
    const sectors = sides.map(side => ({
      count: 0, groups: [] as StatePlayerRanking[][],
      slots: slots.filter(point => defenseSide(point) === side),
    }))
    for (const group of [...groups.values()].sort((a, b) => b.length - a.length)) {
      const cost = (sector: typeof sectors[number]) => {
        const last = sector.slots[sector.count + group.length - 1]
        return last ? distance(last, CAPITAL) : Infinity
      }
      const sector = sectors.reduce((a, b) => cost(a) <= cost(b) ? a : b)
      sector.groups.push(group)
      sector.count += group.length
    }
    for (const sector of sectors) {
      // Reserve the closest positions before clustering, so no inner gap is skipped.
      const slots = sector.slots.slice(0, sector.count)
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

