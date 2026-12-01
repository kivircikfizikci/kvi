import { describe, expect, it } from 'vitest'
import type { MapTower, Player } from '../../types'
import { capturedPositionForMember, hivePlacementForMember } from './hiveFindMe'

const member: Pick<Player, 'id' | 'name'> & { uid?: string } = {
  id: 'local-7',
  uid: '123456',
  name: 'KVI Member',
}

const tower = (id: string, name: string): MapTower => ({
  id, name, x: 512, y: 421, color: '#38bdf8', createdAt: '', updatedAt: '',
})

describe('Hive Planner find-my-position identity', () => {
  it('finds a shelter by local id or game UID', () => {
    expect(hivePlacementForMember([{ playerId: 'other' }, { playerId: 'local-7' }], member)).toEqual({ playerId: 'local-7' })
    expect(hivePlacementForMember([{ playerId: '123456' }], member)).toEqual({ playerId: '123456' })
    expect(hivePlacementForMember([{ playerId: 'other' }], member)).toBeUndefined()
    expect(hivePlacementForMember([{ playerId: 'local-7' }], undefined)).toBeUndefined()
  })

  it('falls back to a captured position by UID, id or name', () => {
    const towers = [tower('other', 'Someone'), tower('123456', 'KVI Member')]
    expect(capturedPositionForMember(towers, member)?.name).toBe('KVI Member')
    expect(capturedPositionForMember([tower('local-7', 'Another name')], member)?.id).toBe('local-7')
    expect(capturedPositionForMember([tower('x', 'KVI Member')], member)?.id).toBe('x')
    expect(capturedPositionForMember(towers, undefined)).toBeUndefined()
  })
})
