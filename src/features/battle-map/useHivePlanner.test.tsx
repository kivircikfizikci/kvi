// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { db } from '../../db'
import { seedPlayers } from '../../db/seed'
import { usePlannerStore } from '../../store/usePlannerStore'
import { DEFAULT_HIVE } from './hiveLayout'
import { useHivePlanner } from './useHivePlanner'

it('removes just the selected former member and restores their shelter on undo', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const current = { ...seedPlayers()[0], id: 'current' }
  const former = { playerId: 'former', name: 'Former', x: 495, y: 402, manual: true }
  const other = { playerId: current.id, name: current.name, x: 498, y: 402 }
  const placements = [former, other]
  const root = createRoot(document.createElement('div'))
  let hive!: ReturnType<typeof useHivePlanner>
  function Planner() {
    hive = useHivePlanner(true, true)
    return null
  }
  try {
    usePlannerStore.setState({ players: [current], loaded: true })
    await db.hivePlans.put({ ...DEFAULT_HIVE, id: 'primary', placements, updatedAt: '2026-12-25' })
    await act(async () => root.render(<Planner />))
    await vi.waitFor(() => expect(hive.ready).toBe(true))
    act(() => hive.chooseTile(former))
    expect(hive.formerMember).toEqual(former)
    act(() => hive.removeFormerMember())
    await vi.waitFor(() => expect(hive.canUndo).toBe(true))
    expect((await db.hivePlans.get('primary'))?.placements).toEqual([other])
    await act(async () => hive.undo())
    expect((await db.hivePlans.get('primary'))?.placements).toEqual(placements)
    act(() => hive.chooseTile(other))
    expect(hive.formerMember).toBeUndefined()
  } finally {
    act(() => root.unmount())
    await db.hivePlans.clear()
    vi.unstubAllGlobals()
  }
})

it('swaps two shelters in one undo step and rejects a resize that would cut off a shelter', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const roster = seedPlayers().slice(0, 2)
  const placements = roster.map((player, index) => ({
    playerId: player.id, name: player.name, x: 495 + index * 3, y: 402,
  }))
  const root = createRoot(document.createElement('div'))
  let hive!: ReturnType<typeof useHivePlanner>
  function Planner() {
    hive = useHivePlanner(true, true)
    return null
  }
  try {
    usePlannerStore.setState({ players: roster, loaded: true })
    await db.hivePlans.put({ ...DEFAULT_HIVE, id: 'primary', placements, updatedAt: '2026-12-25' })
    await act(async () => root.render(<Planner />))
    await vi.waitFor(() => expect(hive.ready).toBe(true))
    act(() => hive.dragShelter(placements[0].playerId, placements[1], placements[1].playerId))
    await vi.waitFor(() => expect(hive.canUndo).toBe(true))
    expect(hive.placements.map(item => [item.x, item.manual])).toEqual([[498, true], [495, true]])
    act(() => hive.editArea({ bounds: { ...DEFAULT_HIVE.bounds, minX: 495 } }))
    expect(hive.feedback?.error).toBe(true)
    expect(hive.settings.bounds).toEqual(DEFAULT_HIVE.bounds)
    await act(async () => hive.undo())
    expect(hive.placements).toEqual(placements)
    act(() => hive.dragShelter(placements[0].playerId, { x: 506, y: 410 }))
    await vi.waitFor(() => expect(hive.canUndo).toBe(true))
    expect(hive.placements[0]).toMatchObject({ x: 506, y: 410, manual: true })
  } finally {
    act(() => root.unmount())
    await db.delete()
    vi.unstubAllGlobals()
  }
})
