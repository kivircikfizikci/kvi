import type { StateAllianceRanking, TerritoryBoundary } from '../../types'
import type { TerritoryPoint } from './mapGeometry'

export const TERRITORY_GOLD_SAND_PER_HOUR: Record<number, number> = {
  1: 100,
  2: 200,
  3: 300,
  4: 400,
  5: 600,
  6: 900,
  7: 1500,
}

export const MAX_TERRITORIES_PER_ALLIANCE = 6
export const TERRITORY_STRATEGY_VERSION = 2

export type TerritoryOwner = NonNullable<TerritoryBoundary['owner']>

export interface TerritoryIncomeRow {
  key: string
  allianceUid?: string
  name: string
  tag: string
  color: string
  rank: number | null
  territoryCount: number
  territoryIncome: number
  capitalIncome: number
  totalIncome: number
}

const palette = ['#38bdf8', '#f97316', '#a78bfa', '#22c55e', '#ef4444', '#eab308', '#ec4899', '#14b8a6', '#60a5fa', '#f59e0b']

export const allianceIdentity = (value: Pick<StateAllianceRanking, 'uid' | 'tag' | 'name'> | TerritoryOwner) =>
  ('uid' in value ? value.uid : value.allianceUid) || `${value.tag}|${value.name}`

export function territoryAllianceColor(value: string) {
  let hash = 0
  for (const char of value) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0
  return palette[Math.abs(hash) % palette.length]
}

export function ownerForAlliance(alliance: StateAllianceRanking, boundaries: TerritoryBoundary[] = []): TerritoryOwner {
  const existing = boundaries.find(boundary => boundary.owner && (
    boundary.owner.allianceUid === alliance.uid ||
    (boundary.owner.tag === alliance.tag && boundary.owner.name === alliance.name)
  ))?.owner
  return {
    allianceUid: alliance.uid || undefined,
    name: alliance.name,
    tag: alliance.tag,
    color: existing?.color ?? territoryAllianceColor(allianceIdentity(alliance)),
  }
}

function ownerKey(owner?: TerritoryBoundary['owner']) {
  return owner ? allianceIdentity(owner) : undefined
}

type BoundarySpan = { territoryId: string; x1: number; x2: number }

function horizontalGap(a: BoundarySpan, b: BoundarySpan) {
  if (a.x2 < b.x1) return b.x1 - a.x2 - 1
  if (b.x2 < a.x1) return a.x1 - b.x2 - 1
  return 0
}

/** Builds a touch/near graph from the measured one-coordinate territory cells. */
export function buildTerritoryAdjacency(boundaries: TerritoryBoundary[], nearGap = 2) {
  const byRow = new Map<number, BoundarySpan[]>()
  for (const boundary of boundaries) {
    for (const run of boundary.runs ?? []) {
      byRow.set(run.y, [...(byRow.get(run.y) ?? []), { territoryId: boundary.territoryId, x1: run.x1, x2: run.x2 }])
    }
    for (const cell of boundary.cells ?? []) {
      byRow.set(cell.y, [...(byRow.get(cell.y) ?? []), { territoryId: boundary.territoryId, x1: cell.x, x2: cell.x }])
    }
  }
  const graph = new Map<string, Set<string>>()
  const connect = (a: string, b: string) => {
    if (a === b) return
    graph.set(a, new Set([...(graph.get(a) ?? []), b]))
    graph.set(b, new Set([...(graph.get(b) ?? []), a]))
  }
  const rows = [...byRow.keys()].sort((a, b) => a - b)
  for (const y of rows) {
    const current = byRow.get(y) ?? []
    for (let offset = 0; offset <= nearGap; offset++) {
      const other = byRow.get(y + offset)
      if (!other) continue
      for (let aIndex = 0; aIndex < current.length; aIndex++) {
        for (let bIndex = offset ? 0 : aIndex + 1; bIndex < other.length; bIndex++) {
          const a = current[aIndex], b = other[bIndex]
          if (horizontalGap(a, b) <= nearGap) connect(a.territoryId, b.territoryId)
        }
      }
    }
  }
  return graph
}

function pathValue(path: string[], territories: Map<string, TerritoryPoint>) {
  return path.reduce((sum, id) => sum + (TERRITORY_GOLD_SAND_PER_HOUR[territories.get(id)?.level ?? 0] ?? 0), 0)
}

function betterPath(a: string[], b: string[], territories: Map<string, TerritoryPoint>) {
  return pathValue(a, territories) !== pathValue(b, territories)
    ? pathValue(a, territories) > pathValue(b, territories) ? a : b
    : a.length >= b.length ? a : b
}

function progressionPath(
  path: string[],
  nextLevel: number,
  available: Set<string>,
  graph: Map<string, Set<string>>,
  territories: Map<string, TerritoryPoint>,
  finalLevel = 6,
): string[] {
  if (nextLevel < 1 || nextLevel > finalLevel) return path
  let best = path
  for (const candidateId of available) {
    if (path.includes(candidateId) || territories.get(candidateId)?.level !== nextLevel) continue
    if (!path.some(territoryId => graph.get(territoryId)?.has(candidateId))) continue
    const candidatePath = progressionPath([...path, candidateId], nextLevel + 1, available, graph, territories, finalLevel)
    best = betterPath(best, candidatePath, territories)
  }
  return best
}

function progressionToFixedLevelSix(
  targetId: string,
  available: Set<string>,
  graph: Map<string, Set<string>>,
  territories: Map<string, TerritoryPoint>,
) {
  let best: string[] = []
  for (const startId of available) {
    if (territories.get(startId)?.level !== 1) continue
    const path = progressionPath([startId], 2, available, graph, territories, 5)
    if (path.length !== 5 || !path.some(territoryId => graph.get(territoryId)?.has(targetId))) continue
    best = betterPath(best, path, territories)
  }
  return best
}

/**
 * Keeps every occupied Level 6 territory fixed. Its owner receives a connected
 * Level 1 through Level 6 route. Other ranked alliances start at Level 1 and can only
 * progress through adjacent 2→3→4→5→6 sites. Remaining capacity may be filled
 * with any adjacent site no more than one level above the alliance's progress.
 */
export function optimizeTerritoryOwnership(
  territories: TerritoryPoint[],
  boundaries: TerritoryBoundary[],
  alliances: StateAllianceRanking[],
) {
  const territoryById = new Map(territories.map(territory => [territory.id, territory]))
  const ranked = [...alliances]
    .filter(alliance => alliance.uid || alliance.tag || alliance.name)
    .sort((a, b) => a.rank - b.rank || b.power - a.power)
  const graph = buildTerritoryAdjacency(boundaries)
  const assigned = new Map<string, TerritoryOwner>()
  const ownedByAlliance = new Map<string, Set<string>>()
  const owners = new Map<string, TerritoryOwner>()

  for (const boundary of boundaries) {
    const territory = territoryById.get(boundary.territoryId)
    if (territory?.level !== 6 || !boundary.owner) continue
    const key = ownerKey(boundary.owner)!
    assigned.set(boundary.territoryId, boundary.owner)
    ownedByAlliance.set(key, new Set([...(ownedByAlliance.get(key) ?? []), territory.id]))
    owners.set(key, boundary.owner)
  }

  const available = new Set(territories.filter(territory => !assigned.has(territory.id)).map(territory => territory.id))
  const rankingByOwner = new Map(ranked.map(alliance => [allianceIdentity(alliance), alliance.rank]))
  const fixedOwners = [...owners.entries()].sort((a, b) =>
    (rankingByOwner.get(a[0]) ?? Number.MAX_SAFE_INTEGER) - (rankingByOwner.get(b[0]) ?? Number.MAX_SAFE_INTEGER))

  const assignPath = (key: string, owner: TerritoryOwner, path: string[]) => {
    const owned = ownedByAlliance.get(key) ?? new Set<string>()
    for (const territoryId of path) {
      if (owned.size >= MAX_TERRITORIES_PER_ALLIANCE || !available.has(territoryId)) continue
      assigned.set(territoryId, owner)
      owned.add(territoryId)
      available.delete(territoryId)
    }
    ownedByAlliance.set(key, owned)
    owners.set(key, owner)
  }

  for (const [key, owner] of fixedOwners) {
    const levelSix = [...(ownedByAlliance.get(key) ?? [])].filter(id => territoryById.get(id)?.level === 6)
    for (const startId of levelSix) {
      const path = progressionToFixedLevelSix(startId, available, graph, territoryById)
      assignPath(key, owner, path)
    }
  }

  for (const alliance of ranked) {
    const owner = ownerForAlliance(alliance, boundaries)
    const key = ownerKey(owner)!
    if ((ownedByAlliance.get(key)?.size ?? 0) > 0) continue
    let best: string[] = []
    for (const startId of available) {
      if (territoryById.get(startId)?.level !== 1) continue
      best = betterPath(best, progressionPath([startId], 2, available, graph, territoryById), territoryById)
    }
    if (!best.length) break
    assignPath(key, owner, best)
  }

  const ownerOrder = [...ranked.map(alliance => {
    const owner = ownerForAlliance(alliance, boundaries)
    return [ownerKey(owner)!, owner] as const
  }), ...fixedOwners.filter(([key]) => !ranked.some(alliance => allianceIdentity(alliance) === key))]
  let changed = true
  while (changed) {
    changed = false
    for (const [key, owner] of ownerOrder) {
      const owned = ownedByAlliance.get(key)
      if (!owned?.size || owned.size >= MAX_TERRITORIES_PER_ALLIANCE) continue
      const highestLevel = Math.max(...[...owned].map(id => territoryById.get(id)?.level ?? 0))
      const candidates = [...available].filter(id => {
        const level = territoryById.get(id)?.level ?? 0
        if (level > highestLevel + 1) return false
        return [...owned].some(ownedId => graph.get(ownedId)?.has(id))
      }).sort((a, b) => {
        const first = territoryById.get(a)!, second = territoryById.get(b)!
        return second.level - first.level || first.x - second.x || first.y - second.y
      })
      if (!candidates.length) continue
      assignPath(key, owner, [candidates[0]])
      changed = true
    }
  }

  const updatedAt = new Date().toISOString()
  return boundaries.map(boundary => ({
    ...boundary,
    owner: assigned.get(boundary.territoryId),
    updatedAt,
  }))
}

export function territoryIncomeRows(
  territories: TerritoryPoint[],
  boundaries: TerritoryBoundary[],
  alliances: StateAllianceRanking[],
  capitalOwner?: TerritoryOwner,
): TerritoryIncomeRow[] {
  const territoryById = new Map(territories.map(territory => [territory.id, territory]))
  const allianceByKey = new Map<string, StateAllianceRanking>()
  for (const alliance of alliances) {
    allianceByKey.set(allianceIdentity(alliance), alliance)
    if (alliance.uid) allianceByKey.set(alliance.uid, alliance)
    allianceByKey.set(`${alliance.tag}|${alliance.name}`, alliance)
  }
  const rows = new Map<string, TerritoryIncomeRow>()
  const ensure = (owner: TerritoryOwner) => {
    const key = ownerKey(owner)!
    const alliance = allianceByKey.get(key) ?? allianceByKey.get(`${owner.tag}|${owner.name}`)
    const current = rows.get(key) ?? {
      key,
      allianceUid: owner.allianceUid,
      name: owner.name,
      tag: owner.tag,
      color: owner.color,
      rank: alliance?.rank ?? null,
      territoryCount: 0,
      territoryIncome: 0,
      capitalIncome: 0,
      totalIncome: 0,
    }
    rows.set(key, current)
    return current
  }
  for (const boundary of boundaries) {
    const territory = territoryById.get(boundary.territoryId)
    if (!territory || !boundary.owner) continue
    const row = ensure(boundary.owner)
    row.territoryCount += 1
    row.territoryIncome += TERRITORY_GOLD_SAND_PER_HOUR[territory.level] ?? 0
  }
  if (capitalOwner) ensure(capitalOwner).capitalIncome = TERRITORY_GOLD_SAND_PER_HOUR[7]
  for (const row of rows.values()) row.totalIncome = row.territoryIncome + row.capitalIncome
  return [...rows.values()].sort((a, b) =>
    b.totalIncome - a.totalIncome ||
    (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name))
}

export function resetTerritoryOwnership(territories: TerritoryPoint[], boundaries: TerritoryBoundary[]) {
  const levels = new Map(territories.map(territory => [territory.id, territory.level]))
  const updatedAt = new Date().toISOString()
  return boundaries.map(boundary => levels.get(boundary.territoryId) === 6
    ? boundary
    : { ...boundary, owner: undefined, updatedAt })
}

