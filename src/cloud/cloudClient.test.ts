import { expect, it } from 'vitest'
import { compactMembershipHistory, compactTerritoryPlan } from './cloudClient'
import type { AllianceMembershipChange, StateSnapshot } from '../types'
import { mapSeason, mergeSeasonBoundaries } from '../features/battle-map/mapSeasons'

it('restores measured boundaries and preserves custom geometry, ownership and neutral Capital', () => {
  const season = mapSeason('season-2')
  const boundaries = mergeSeasonBoundaries(season)
  boundaries[0].owner = { tag: 'F4FO', name: 'FatalOutcomes', color: '#ff9900' }
  boundaries[1].runs = [{ y: 1, x1: 2, x2: 3 }]
  const plan = compactTerritoryPlan({ id: 'primary', boundaries, updatedAt: '', capitalOwner: null })!
  const stored = JSON.parse(JSON.stringify(plan))
  expect(stored.boundaries[0].runs).toBeUndefined()
  expect(stored.boundaries[1].runs).toEqual(boundaries[1].runs)
  expect(mergeSeasonBoundaries(season, stored.boundaries)).toEqual(boundaries)
  expect(stored.capitalOwner).toBeNull()
})

it('keeps 30 rankings and the latest membership history within the cloud limit', () => {
  const changes: AllianceMembershipChange[] = Array.from({ length: 200 }, (_, index) => ({
    id: `2026-12-01T10:00:00.000Z:joined:${index}`, uid: String(index),
    name: `Player ${index}`, type: 'joined', detectedAt: '2026-12-01T10:00:00.000Z',
    power: 100_000_000, totalKills: 1_000, allianceRank: 'R3',
  }))
  const snapshots: StateSnapshot[] = Array.from({ length: 30 }, (_, index) => ({
    id: String(index), capturedAt: new Date(Date.UTC(2026, 11, 30 - index)).toISOString(),
    playerRanking: Array.from({ length: 150 }, (_, rank) => ({
      uid: String(rank), rank, name: `Player ${rank}`, level: 30, power: 100_000_000,
      totalKills: 1000, allianceTag: 'F4FO', allianceName: 'FatalOutcomes', country: 'TR', sex: 1,
    })),
    allianceRanking: Array.from({ length: 50 }, (_, rank) => ({
      uid: String(rank), rank, name: `Alliance ${rank}`, tag: 'F4FO', power: 100_000_000,
      leader: 'Leader', currentMembers: 95, maxMembers: 100, country: 'TR',
    })),
    allianceMembers: Array.from({ length: 100 }, (_, rank) => ({
      uid: String(rank), name: `Member ${rank}`, power: 100_000_000, totalKills: 1000, level: 30,
    })),
    membershipChanges: changes.slice(0, 200 - index),
  }))
  const compact = compactMembershipHistory(snapshots)
  expect(compact).toHaveLength(30)
  expect(compact[0].membershipChanges).toEqual(changes)
  expect(compact.slice(1).every(snapshot => snapshot.membershipChanges?.length === 0)).toBe(true)
  expect(compact.map(snapshot => snapshot.playerRanking)).toEqual(snapshots.map(snapshot => snapshot.playerRanking))
  const territoryBoundaryPlan = { boundaries: mapSeason('season-2').boundaries }
  const size = (stateSnapshots: StateSnapshot[]) =>
    new TextEncoder().encode(JSON.stringify({ stateSnapshots, territoryBoundaryPlan })).length
  expect(size(snapshots)).toBeGreaterThan(2_000_000)
  expect(size(compact)).toBeLessThan(2_000_000)
})
