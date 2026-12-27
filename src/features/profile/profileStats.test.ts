import { describe,expect,it } from 'vitest'
import type { Player,StateSnapshot } from '../../types'
import { memberChanges,memberHistory,memberNameHistory } from './profileStats'

const player={uid:'12345678',totalPower:150,totalKills:15,mainBuildingLevel:20} as Player
const snapshots=[
  {id:'2',capturedAt:'2026-12-02T00:00:00Z',allianceMembers:[{uid:'12345678',name:'KVI',power:150,totalKills:15,level:20}],playerRanking:[],allianceRanking:[]},
  {id:'1',capturedAt:'2026-12-01T00:00:00Z',allianceMembers:[{uid:'12345678',name:'KVI',power:100,totalKills:10,level:19}],playerRanking:[],allianceRanking:[]},
] as StateSnapshot[]

describe('member profile history',()=>{
  it('shows prior names by UID and keeps undated aliases separate', () => {
    const renamed = { ...player, name: 'New', gameAliases: ['KVI', 'Old', 'old'] }
    const captures = [
      { ...snapshots[0], allianceMembers: [{ ...snapshots[0].allianceMembers![0], name: 'New' }] },
      snapshots[1],
    ]
    const change = { previousName: 'KVI', newName: 'New', detectedAt: snapshots[0].capturedAt }
    const expected = { changes: [change], olderNames: ['Old'] }
    expect(memberNameHistory(renamed, captures)).toEqual(expected)
    expect(memberNameHistory({ ...renamed, nameChanges: [change] }, captures)).toEqual(expected)
    expect(memberNameHistory({ ...renamed, uid: '87654321', gameAliases: [] }, captures).changes).toEqual([])
  })

  it('orders captures and calculates changes',()=>{
    const history=memberHistory('12345678',snapshots)
    expect(history.map(row=>row.power)).toEqual([100,150])
    expect(memberChanges(player,history)).toEqual({power:50,kills:5,level:1})
  })
})
