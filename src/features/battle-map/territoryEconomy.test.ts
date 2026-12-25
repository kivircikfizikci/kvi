import { describe, expect, it } from 'vitest'
import type { StateAllianceRanking, TerritoryBoundary } from '../../types'
import type { TerritoryPoint } from './mapGeometry'
import { MAX_TERRITORIES_PER_ALLIANCE, buildTerritoryAdjacency, optimizeTerritoryOwnership, resolveCapitalOwner, resetTerritoryOwnership, territoryIncomeRows } from './territoryEconomy'
import { mapSeason } from './mapSeasons'

const alliance = (rank: number, tag: string): StateAllianceRanking => ({
  uid: tag, tag, name: `${tag} Alliance`, rank, power: 1000 - rank,
  leader: '', currentMembers: 100, maxMembers: 100,
})
const owner = (tag: string) => ({ allianceUid: tag, tag, name: `${tag} Alliance`, color: '#123456' })
const chain = (tag: string, y: number, maxLevel = 6): TerritoryPoint[] =>
  Array.from({ length: maxLevel }, (_, index) => ({
    id: `${tag}-l${index + 1}`, name: `Level ${index + 1}`, level: (index + 1) as TerritoryPoint['level'], x: index * 3, y,
  }))
const territories: TerritoryPoint[] = [...chain('a', 0), ...chain('b', 10), ...chain('c', 20, 3)]
const boundaries = territories.map(territory => ({
  territoryId: territory.id,
  runs: [{ y: territory.y, x1: territory.x, x2: territory.x }],
  cellSize: 1,
  cellAnchor: 'center' as const,
  owner: territory.id === 'a-l6' ? owner('A') : territory.id === 'b-l6' ? owner('B') : undefined,
  updatedAt: '',
})) satisfies TerritoryBoundary[]

describe('Season 2 territory economy', () => {
  it('keeps Level 6 owners fixed and caps every alliance at six territories', () => {
    const result = optimizeTerritoryOwnership(territories, boundaries, [alliance(1, 'A'), alliance(2, 'B'), alliance(3, 'C')])
    expect(result.find(item => item.territoryId === 'a-l6')?.owner?.tag).toBe('A')
    expect(result.find(item => item.territoryId === 'b-l6')?.owner?.tag).toBe('B')
    const counts = new Map<string, number>()
    for (const boundary of result) if (boundary.owner) counts.set(boundary.owner.tag, (counts.get(boundary.owner.tag) ?? 0) + 1)
    expect(Math.max(...counts.values())).toBe(MAX_TERRITORIES_PER_ALLIANCE)
    expect(counts.get('A')).toBe(6)
    const rows = territoryIncomeRows(territories, result, [alliance(1, 'A'), alliance(2, 'B'), alliance(3, 'C')])
    expect(rows.find(row => row.tag === 'A')!.totalIncome).toBeGreaterThan(rows.find(row => row.tag === 'C')!.totalIncome)
    const graph = buildTerritoryAdjacency(result)
    for (const tag of ['A', 'B', 'C']) {
      const ids = result.filter(item => item.owner?.tag === tag).map(item => item.territoryId)
      const visited = new Set(ids.slice(0, 1)), pending = ids.slice(0, 1)
      while (pending.length) for (const neighbor of graph.get(pending.shift()!) ?? []) if (ids.includes(neighbor) && !visited.has(neighbor)) { visited.add(neighbor); pending.push(neighbor) }
      expect(visited.size).toBe(ids.length)
    }
  })

  it('keeps a transferred or neutral Capital after reloading the saved plan', () => {
    const ranked = [alliance(1, 'A'), alliance(2, 'B')]
    const income = (saved: ReturnType<typeof resolveCapitalOwner>) => {
      const plan = JSON.parse(JSON.stringify({ capitalOwner: saved }))
      const capital = resolveCapitalOwner(plan.capitalOwner, ranked[1], boundaries)
      const rows = territoryIncomeRows(territories, boundaries, ranked, capital ?? undefined)
      return ranked.map(item => rows.find(row => row.tag === item.tag)?.capitalIncome)
    }
    expect(income(undefined)).toEqual([0, 1500])
    expect(income(owner('A'))).toEqual([1500, 0])
    expect(income(null)).toEqual([0, 0])
  })

  it('adds Capital income without counting it as a territory', () => {
    const result = optimizeTerritoryOwnership(territories, boundaries, [alliance(1, 'A'), alliance(2, 'B'), alliance(3, 'C')])
    const row = territoryIncomeRows(territories, result, [alliance(1, 'A'), alliance(2, 'B')], owner('B')).find(item => item.tag === 'B')!
    expect(row.capitalIncome).toBe(1500)
    expect(row.totalIncome).toBe(row.territoryIncome + 1500)
    expect(row.territoryCount).toBeLessThanOrEqual(6)
  })

  it('resets Levels 1 to 5 while preserving Level 6 ownership', () => {
    const assigned = boundaries.map(boundary => ({ ...boundary, owner: boundary.owner ?? owner('C') }))
    const reset = resetTerritoryOwnership(territories, assigned)
    expect(reset.find(item => item.territoryId === 'a-l6')?.owner?.tag).toBe('A')
    expect(reset.find(item => item.territoryId === 'a-l5')?.owner).toBeUndefined()
  })

  it('releases low-level route sites after unlocking more profitable connected sites', () => {
    const route = chain('route', 0)
    const profitable: TerritoryPoint[] = [
      { id: 'extra-5-a', name: 'Level 5', level: 5, x: 15, y: 2 },
      { id: 'extra-5-b', name: 'Level 5', level: 5, x: 12, y: 2 },
    ]
    const localTerritories = [...route, ...profitable]
    const localBoundaries = localTerritories.map(territory => ({
      territoryId: territory.id,
      runs: [{ y: territory.y, x1: territory.x, x2: territory.x }],
      cellSize: 1,
      cellAnchor: 'center' as const,
      owner: territory.level === 6 ? owner('A') : undefined,
      updatedAt: '',
    })) satisfies TerritoryBoundary[]
    const result = optimizeTerritoryOwnership(localTerritories, localBoundaries, [alliance(1, 'A')])
    const ownedLevels = result.filter(item => item.owner?.tag === 'A')
      .map(item => localTerritories.find(territory => territory.id === item.territoryId)!.level)
    expect(ownedLevels).not.toContain(1)
    expect(ownedLevels).not.toContain(2)
    expect(territoryIncomeRows(localTerritories, result, [alliance(1, 'A')])[0].territoryIncome).toBe(3400)
  })

  it('creates connected legal progression routes on all 86 measured regions', () => {
    const season = mapSeason('season-2')
    const ranked = Array.from({ length: 20 }, (_, index) => alliance(index + 1, `R${index + 1}`))
    let fixedIndex = 0
    const measured = season.boundaries.map(boundary => ({
      ...boundary,
      owner: season.territories.find(territory => territory.id === boundary.territoryId)?.level === 6
        ? (++fixedIndex === 2
          ? { tag: 'R2', name: 'Legacy R2 owner', color: '#123456' }
          : owner(`R${fixedIndex}`)) : undefined,
    }))
    const result = optimizeTerritoryOwnership(season.territories, measured, ranked)
    const graph = buildTerritoryAdjacency(result)
    const rows = territoryIncomeRows(season.territories, result, ranked)
    for (const fixedTag of ['R1', 'R2', 'R3']) expect(rows.find(row => row.tag === fixedTag)?.territoryCount, fixedTag).toBe(6)
    const rowsWithCapital = territoryIncomeRows(season.territories, result, ranked, owner('R2'))
    expect(rowsWithCapital.find(row => row.tag === 'R2')!.totalIncome)
      .toBeGreaterThan(rowsWithCapital.find(row => row.tag === 'R3')!.totalIncome)
    for (const row of rows) {
      const owned = result.filter(boundary => boundary.owner?.tag === row.tag).map(boundary => boundary.territoryId)
      expect(owned.length).toBeLessThanOrEqual(6)
      const visited = new Set(owned.slice(0, 1)), pending = owned.slice(0, 1)
      while (pending.length) for (const neighbor of graph.get(pending.shift()!) ?? []) if (owned.includes(neighbor) && !visited.has(neighbor)) { visited.add(neighbor); pending.push(neighbor) }
      expect(visited.size).toBe(owned.length)
    }
  })
})

