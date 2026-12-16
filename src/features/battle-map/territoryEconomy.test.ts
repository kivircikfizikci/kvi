import { describe, expect, it } from 'vitest'
import type { StateAllianceRanking, TerritoryBoundary } from '../../types'
import type { TerritoryPoint } from './mapGeometry'
import { MAX_TERRITORIES_PER_ALLIANCE, optimizeTerritoryOwnership, resetTerritoryOwnership, territoryIncomeRows } from './territoryEconomy'

const alliance = (rank: number, tag: string): StateAllianceRanking => ({
  uid: tag, tag, name: `${tag} Alliance`, rank, power: 1000 - rank,
  leader: '', currentMembers: 100, maxMembers: 100,
})
const owner = (tag: string) => ({ allianceUid: tag, tag, name: `${tag} Alliance`, color: '#123456' })
const territories: TerritoryPoint[] = [
  { id: 'l6-a', name: 'Temple', level: 6, x: 10, y: 10 },
  { id: 'l6-b', name: 'Temple', level: 6, x: 90, y: 90 },
  ...Array.from({ length: 8 }, (_, index) => ({ id: `l5-${index}`, name: 'Altar', level: 5 as const, x: 20 + index, y: 20 })),
  ...Array.from({ length: 5 }, (_, index) => ({ id: `l4-${index}`, name: 'Fortress', level: 4 as const, x: 50 + index, y: 50 })),
]
const boundaries = territories.map(territory => ({
  territoryId: territory.id,
  runs: [{ y: territory.y, x1: territory.x, x2: territory.x }],
  cellSize: 1,
  cellAnchor: 'center' as const,
  owner: territory.id === 'l6-a' ? owner('A') : territory.id === 'l6-b' ? owner('B') : undefined,
  updatedAt: '',
})) satisfies TerritoryBoundary[]

describe('Season 2 territory economy', () => {
  it('keeps Level 6 owners fixed and caps every alliance at six territories', () => {
    const result = optimizeTerritoryOwnership(territories, boundaries, [alliance(1, 'A'), alliance(2, 'B'), alliance(3, 'C')])
    expect(result.find(item => item.territoryId === 'l6-a')?.owner?.tag).toBe('A')
    expect(result.find(item => item.territoryId === 'l6-b')?.owner?.tag).toBe('B')
    const counts = new Map<string, number>()
    for (const boundary of result) if (boundary.owner) counts.set(boundary.owner.tag, (counts.get(boundary.owner.tag) ?? 0) + 1)
    expect(Math.max(...counts.values())).toBe(MAX_TERRITORIES_PER_ALLIANCE)
    expect(counts.get('A')).toBe(6)
    const rows = territoryIncomeRows(territories, result, [alliance(1, 'A'), alliance(2, 'B'), alliance(3, 'C')])
    expect(rows.find(row => row.tag === 'A')!.totalIncome).toBeGreaterThan(rows.find(row => row.tag === 'C')!.totalIncome)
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
    expect(reset.find(item => item.territoryId === 'l6-a')?.owner?.tag).toBe('A')
    expect(reset.find(item => item.territoryId === 'l5-0')?.owner).toBeUndefined()
  })
})

