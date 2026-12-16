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

function distanceToOwned(territory: TerritoryPoint, owned: TerritoryPoint[]) {
  if (!owned.length) return Number.POSITIVE_INFINITY
  return Math.min(...owned.map(point => Math.hypot(point.x - territory.x, point.y - territory.y)))
}

/**
 * Keeps every occupied Level 6 territory fixed, then gives the highest-value
 * remaining sites to alliances in State rank order. Equal-value sites are
 * selected nearest to that alliance's existing cluster.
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
  const assigned = new Map<string, TerritoryOwner>()
  const counts = new Map<string, number>()
  const ownedPoints = new Map<string, TerritoryPoint[]>()

  for (const boundary of boundaries) {
    const territory = territoryById.get(boundary.territoryId)
    if (territory?.level !== 6 || !boundary.owner) continue
    const key = ownerKey(boundary.owner)!
    assigned.set(boundary.territoryId, boundary.owner)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    ownedPoints.set(key, [...(ownedPoints.get(key) ?? []), territory])
  }

  const available = territories.filter(territory => territory.level !== 6)
  for (const alliance of ranked) {
    const owner = ownerForAlliance(alliance, boundaries)
    const key = ownerKey(owner)!
    while ((counts.get(key) ?? 0) < MAX_TERRITORIES_PER_ALLIANCE && available.length) {
      const cluster = ownedPoints.get(key) ?? []
      available.sort((a, b) =>
        b.level - a.level ||
        distanceToOwned(a, cluster) - distanceToOwned(b, cluster) ||
        a.x - b.x || a.y - b.y)
      const territory = available.shift()!
      assigned.set(territory.id, owner)
      counts.set(key, (counts.get(key) ?? 0) + 1)
      ownedPoints.set(key, [...cluster, territory])
    }
    if (!available.length) break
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

