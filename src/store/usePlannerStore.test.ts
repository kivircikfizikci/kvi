import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seedPlayers } from '../db/seed'
import type { Plan, Player } from '../types'
import { matchedGamePlayer, usePlannerStore } from './usePlannerStore'

const player: Player = {
  ...seedPlayers()[0],
  uid: '10000001',
  formations: { 1: { power: 100_000_000 }, 2: { power: 50_000_000 }, 3: { power: null }, 4: { power: null } },
  availability: 'both',
}
const assignment = { playerId: player.id, formation: 2, locked: false } as const
const plan: Plan = {
  id: 'plan',
  name: 'Test plan',
  rounds: {
    1: [{ id: 'source', name: 'Source', leader: null, participants: [assignment] },
      { id: 'target', name: 'Target', leader: null, participants: [] }],
    2: [],
  },
  roundTimes: { 1: '', 2: '' },
  rules: { enforceRoundExclusivity: true, enforceCapacity: true, enforceAvailability: true, maxRalliesPerRound: 12, minimumRallyPower: null },
  optimizationMode: 'maximum',
  objectiveScore: 0,
  createdAt: '2026-11-26T00:00:00Z',
  updatedAt: '2026-11-26T00:00:00Z',
}

describe('Alliance roster updates', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    usePlannerStore.getState().hydrateCloud([player], [structuredClone(plan)], plan.id)
    usePlannerStore.setState({ cloudCanEdit: true, error: null })
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps archived plans intact when a member leaves the roster', () => {
    usePlannerStore.getState().archivePlayersByUid([player.uid!])
    expect(usePlannerStore.getState().players).toEqual([])
    expect(usePlannerStore.getState().plans).toEqual([plan])
  })

  it('records each rename including a return to an earlier name, only once per capture', () => {
    const sync = (name: string, date: string) => usePlannerStore.getState().syncGameRoster(
      [{ uid: player.uid, name, power: player.totalPower, rank: 1 }], {}, date,
    )
    sync('New name', '2026-12-20T00:00:00Z')
    sync('New name', '2026-12-20T00:00:00Z')
    sync(player.name, '2026-12-21T00:00:00Z')
    expect(usePlannerStore.getState().players[0].nameChanges).toEqual([
      { previousName: player.name, newName: 'New name', detectedAt: '2026-12-20T00:00:00Z' },
      { previousName: 'New name', newName: player.name, detectedAt: '2026-12-21T00:00:00Z' },
    ])
  })
})

it('matches roster entries by UID without taking over an existing same-name player', () => {
  const renamed = { ...player, name: 'Previous name' }
  expect(matchedGamePlayer([player], player.name, 'different-uid')).toBeUndefined()
  expect(matchedGamePlayer([renamed], player.name, player.uid)).toBe(renamed)
  expect(matchedGamePlayer([{ ...player, uid: undefined }], player.name, player.uid)?.id).toBe(player.id)
})
