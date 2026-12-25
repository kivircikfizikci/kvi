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
export const TERRITORY_STRATEGY_VERSION = 4

export type TerritoryOwner = NonNullable<TerritoryBoundary['owner']>

export function resolveCapitalOwner(
  saved: TerritoryOwner | null | undefined,
  rankTwo: StateAllianceRanking | undefined,
  boundaries: TerritoryBoundary[],
) {
  // Null records a deliberate neutral assignment. Older plans omitted the field.
  if (saved !== undefined || !rankTwo) return saved
  return ownerForAlliance(rankTwo, boundaries)
}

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

function rankedAllianceForOwner(owner: TerritoryOwner, alliances: StateAllianceRanking[]) {
  const text = (value?: string) => (value ?? '').trim().toLocaleLowerCase()
  return alliances.find(alliance => owner.allianceUid && alliance.uid === owner.allianceUid) ??
    alliances.find(alliance => text(alliance.tag) === text(owner.tag)) ??
    alliances.find(alliance => text(alliance.name) === text(owner.name))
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

function betterCluster(a: string[], b: string[], territories: Map<string, TerritoryPoint>) {
  return pathValue(a, territories) !== pathValue(b, territories)
    ? pathValue(a, territories) > pathValue(b, territories) ? a : b
    : a.length !== b.length ? a.length > b.length ? a : b
      : a.join('|').localeCompare(b.join('|')) <= 0 ? a : b
}

type ProgressionRoute = { path: string[]; anchorId: string; unlockedLevel: number }

function progressionRoutes(
  available: Set<string>,
  graph: Map<string, Set<string>>,
  territories: Map<string, TerritoryPoint>,
  finalLevel = 6,
) {
  const routes: ProgressionRoute[] = []
  const visited = new Set<string>()
  const visit = (path: string[], nextLevel: number) => {
    const pathKey = path.join('|')
    if (visited.has(pathKey)) return
    visited.add(pathKey)
    const anchorId = path[path.length - 1]
    const unlockedLevel = territories.get(anchorId)?.level ?? 0
    routes.push({ path, anchorId, unlockedLevel })
    if (nextLevel > finalLevel) return
    for (const candidateId of available) {
      if (path.includes(candidateId) || territories.get(candidateId)?.level !== nextLevel) continue
      if (!path.some(territoryId => graph.get(territoryId)?.has(candidateId))) continue
      visit([...path, candidateId], nextLevel + 1)
    }
  }
  for (const startId of available) if (territories.get(startId)?.level === 1) visit([startId], 2)
  return routes
}

function connectedClusterCandidates(
  anchors: string[],
  pool: Set<string>,
  unlockedLevel: number,
  graph: Map<string, Set<string>>,
  territories: Map<string, TerritoryPoint>,
) {
  const start = [...new Set(anchors)].sort()
  if (!start.length || start.length > MAX_TERRITORIES_PER_ALLIANCE) return [] as string[][]
  const allowed = new Set([...pool].filter(id => (territories.get(id)?.level ?? 0) <= unlockedLevel))
  for (const anchor of start) allowed.add(anchor)
  let states = new Map([[start.join('|'), start]])
  while (states.size && states.values().next().value!.length < MAX_TERRITORIES_PER_ALLIANCE) {
    const next = new Map<string, string[]>()
    for (const state of states.values()) {
      for (const territoryId of state) {
        for (const candidateId of graph.get(territoryId) ?? []) {
          if (!allowed.has(candidateId) || state.includes(candidateId)) continue
          const candidate = [...state, candidateId].sort()
          next.set(candidate.join('|'), candidate)
        }
      }
    }
    if (!next.size) break
    states = next
  }
  return [...states.values()].sort((a, b) =>
    pathValue(b, territories) - pathValue(a, territories) || a.join('|').localeCompare(b.join('|')))
}

function bestConnectedCluster(
  anchors: string[],
  pool: Set<string>,
  unlockedLevel: number,
  graph: Map<string, Set<string>>,
  territories: Map<string, TerritoryPoint>,
) {
  return connectedClusterCandidates(anchors, pool, unlockedLevel, graph, territories)[0] ?? []
}

/**
 * Capture access is proven with a connected Level 1 through unlocked-level route.
 * The final six-site cluster then maximizes Gold Sand while staying connected;
 * temporary low-level route sites may be released after higher levels are unlocked.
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
    const matchingAlliance = rankedAllianceForOwner(boundary.owner, ranked)
    const fixedOwner = matchingAlliance ? {
      ...boundary.owner,
      allianceUid: matchingAlliance.uid || boundary.owner.allianceUid,
      tag: matchingAlliance.tag || boundary.owner.tag,
      name: matchingAlliance.name || boundary.owner.name,
    } : boundary.owner
    const key = matchingAlliance ? allianceIdentity(matchingAlliance) : ownerKey(fixedOwner)!
    assigned.set(boundary.territoryId, fixedOwner)
    ownedByAlliance.set(key, new Set([...(ownedByAlliance.get(key) ?? []), territory.id]))
    owners.set(key, fixedOwner)
  }

  const available = new Set(territories.filter(territory => !assigned.has(territory.id)).map(territory => territory.id))
  const fixedOwners = [...owners.entries()].sort((a, b) =>
    (rankedAllianceForOwner(a[1], ranked)?.rank ?? Number.MAX_SAFE_INTEGER) -
    (rankedAllianceForOwner(b[1], ranked)?.rank ?? Number.MAX_SAFE_INTEGER))

  const assignCluster = (key: string, owner: TerritoryOwner, cluster: string[]) => {
    const owned = ownedByAlliance.get(key) ?? new Set<string>()
    for (const territoryId of cluster) {
      if (owned.size >= MAX_TERRITORIES_PER_ALLIANCE || !available.has(territoryId)) continue
      assigned.set(territoryId, owner)
      owned.add(territoryId)
      available.delete(territoryId)
    }
    ownedByAlliance.set(key, owned)
    owners.set(key, owner)
  }

  const fixedPlans = fixedOwners.map(([key, owner]) => {
    const anchors = [...(ownedByAlliance.get(key) ?? [])].filter(id => territoryById.get(id)?.level === 6)
    return {
      key, owner,
      candidates: connectedClusterCandidates(anchors, new Set([...available, ...anchors]), 6, graph, territoryById),
    }
  })
  const chooseFixedClusters = (index: number, used: Set<string>, chosen: string[][]): string[][] | undefined => {
    if (index >= fixedPlans.length) return chosen
    for (const cluster of fixedPlans[index].candidates) {
      const nonAnchorCells = cluster.filter(id => available.has(id))
      if (nonAnchorCells.some(id => used.has(id))) continue
      const result = chooseFixedClusters(index + 1, new Set([...used, ...nonAnchorCells]), [...chosen, cluster])
      if (result) return result
    }
    return undefined
  }
  const fixedClusters = chooseFixedClusters(0, new Set(), [])
  for (let index = 0; index < fixedPlans.length; index++) {
    const plan = fixedPlans[index]
    const fallbackAnchors = [...(ownedByAlliance.get(plan.key) ?? [])]
    assignCluster(plan.key, plan.owner, fixedClusters?.[index] ?? fallbackAnchors)
  }

  for (const alliance of ranked) {
    const owner = ownerForAlliance(alliance, boundaries)
    const key = ownerKey(owner)!
    if ((ownedByAlliance.get(key)?.size ?? 0) > 0) continue
    const routes = progressionRoutes(available, graph, territoryById)
    const routesByAnchor = new Map(routes.map(route => [route.anchorId, route]))
    let best: string[] = []
    for (const route of routesByAnchor.values()) {
      const cluster = bestConnectedCluster([route.anchorId], available, route.unlockedLevel, graph, territoryById)
      best = betterCluster(best, cluster, territoryById)
    }
    if (!best.length) break
    assignCluster(key, owner, best)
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

