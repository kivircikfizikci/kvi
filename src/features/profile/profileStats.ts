import type { Player, StateSnapshot } from '../../types'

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
