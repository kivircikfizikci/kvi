import type { MapTower, Player } from '../../types'

export type HiveMemberIdentity = Pick<Player, 'id' | 'name'> & { uid?: string }

/** Placements are keyed by the local roster id, but imports can also use the game UID. */
export function hivePlacementForMember<T extends { playerId: string }>(
  placements: readonly T[],
  member?: HiveMemberIdentity,
): T | undefined {
  if (!member) return undefined
  return placements.find(placement =>
    placement.playerId === member.id || (Boolean(member.uid) && placement.playerId === member.uid),
  )
}

/** Fall back to the latest captured game position when no shelter was planned. */
export function capturedPositionForMember(towers: readonly MapTower[], member?: HiveMemberIdentity) {
  if (!member) return undefined
  return towers.find(tower =>
    tower.id === member.uid || tower.id === member.id || tower.name === member.name,
  )
}
