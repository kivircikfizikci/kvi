import type { Player, PlayerRename, StateSnapshot } from '../../types'
import { normalizeGameName } from '../../store/usePlannerStore'

export function memberNameHistory(player: Player, snapshots: StateSnapshot[]) {
  const changes: PlayerRename[] = [...(player.nameChanges ?? [])]
  const captures = [...snapshots].sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt))
  let previousName: string | undefined
  for (const snapshot of captures) {
    if (!player.uid || !Number.isFinite(Date.parse(snapshot.capturedAt))) continue
    const name = snapshot.allianceMembers?.find(member => member.uid === player.uid)?.name
    if (!name?.trim()) continue
    if (previousName && normalizeGameName(previousName) !== normalizeGameName(name)) {
      const alreadyRecorded = changes.some(change => change.detectedAt === snapshot.capturedAt &&
        normalizeGameName(change.newName) === normalizeGameName(name))
      if (!alreadyRecorded) changes.push({ previousName, newName: name, detectedAt: snapshot.capturedAt })
    }
    previousName = name
  }
  changes.sort((a, b) => Date.parse(b.detectedAt) - Date.parse(a.detectedAt))
  const known = new Set([player.name, ...changes.flatMap(change => [change.previousName, change.newName])].map(normalizeGameName))
  const olderNames = (player.gameAliases ?? []).filter(name => {
    const key = normalizeGameName(name)
    if (!key || known.has(key)) return false
    known.add(key)
    return true
  })
  return { changes, olderNames }
}

export interface MemberHistoryPoint { capturedAt:string; power:number; kills:number|null; level:number|null; rank:number|null }

export function memberHistory(uid:string,snapshots:StateSnapshot[]):MemberHistoryPoint[]{
  return snapshots.flatMap(snapshot=>{
    const member=snapshot.allianceMembers?.find(row=>row.uid===uid)
    const ranked=snapshot.playerRanking.find(row=>row.uid===uid)
    const row=member??ranked
    if(!row)return []
    return [{capturedAt:snapshot.capturedAt,power:'power' in row?row.power:0,kills:row.totalKills??null,level:'level' in row?row.level:null,rank:'rank' in row?row.rank:null}]
  }).sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt))
}

export function memberChanges(player:Player,history:MemberHistoryPoint[]){
  const first=history.at(0),last=history.at(-1)
  return {
    power:(last?.power??player.totalPower)-(first?.power??player.totalPower),
    kills:(last?.kills??player.totalKills??0)-(first?.kills??player.totalKills??0),
    level:(last?.level??player.mainBuildingLevel??0)-(first?.level??player.mainBuildingLevel??0),
  }
}
