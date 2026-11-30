import { describe, expect, it } from 'vitest'
import type { BlackGoldParticipant } from '../../types'
import {
  BGB_GRID_SIZE, BLACK_GOLD_LANDING_SLOTS, BLACK_GOLD_LANDING_ZONES, BLACK_GOLD_OBJECTIVES, blackGoldExportCamera,
  blackGoldRosterLimitError, fromGamePoint, landingSlots, landingZoneContains, projectBlackGold,
  toGamePoint, unprojectBlackGold, validateBlackGoldPosition, type BlackGoldBaseSide,
} from './blackGoldGeometry'

const participant=(overrides:Partial<BlackGoldParticipant>={}):BlackGoldParticipant=>({id:'p1',name:'Alpha',role:'active',color:'#38bdf8',createdAt:'x',updatedAt:'x',...overrides})

describe('Black Gold battlefield geometry',()=>{
  it('maps the real 100 by 100 game window',()=>{
    expect(BGB_GRID_SIZE).toBe(100)
    expect(toGamePoint({x:1,y:98})).toEqual({x:451,y:451})
    expect(toGamePoint({x:98,y:1})).toEqual({x:548,y:548})
    expect(fromGamePoint({x:456,y:498})).toEqual({x:6,y:51})
    expect(fromGamePoint({x:499,y:499})).toEqual({x:49,y:50})
  })
  it('places every live objective on the map',()=>{
    expect(BLACK_GOLD_OBJECTIVES).toHaveLength(13)
    expect(BLACK_GOLD_OBJECTIVES.filter(item=>item.type==='oil-refinery')).toHaveLength(6)
    expect(BLACK_GOLD_OBJECTIVES.find(item=>item.id==='rare-earth-factory')).toMatchObject({x:49,y:50})
    expect(BLACK_GOLD_OBJECTIVES.find(item=>item.id==='base-south-west')).toMatchObject({x:1,y:98})
    expect(BLACK_GOLD_OBJECTIVES.every(item=>item.x>=0&&item.x<BGB_GRID_SIZE&&item.y>=0&&item.y<BGB_GRID_SIZE)).toBe(true)
    expect(BLACK_GOLD_OBJECTIVES.map(item=>[item.name,toGamePoint(item)])).toEqual([
      ['Rare Earth Factory',{x:499,y:499}],
      ['Oil Refinery',{x:456,y:498}],
      ['Oil Refinery',{x:477,y:520}],
      ['Oil Refinery',{x:517,y:517}],
      ['Oil Refinery',{x:541,y:499}],
      ['Oil Refinery',{x:520,y:477}],
      ['Oil Refinery',{x:480,y:480}],
      ['Military Base',{x:456,y:541}],
      ['Military Base',{x:541,y:456}],
      ['Field Hospital',{x:499,y:535}],
      ['Field Hospital',{x:498,y:462}],
      ['Base',{x:451,y:451}],
      ['Base',{x:548,y:548}],
    ])
  })
  it('round trips screen and grid coordinates',()=>{const camera={x:49.5,y:49.5,zoom:.3},screen=projectBlackGold({x:31,y:68},camera,900,700);expect(unprojectBlackGold(screen.x,screen.y,camera,900,700)).toEqual({x:31,y:68})})
  it('blocks fixed objectives and overlapping shelters',()=>{
    expect(validateBlackGoldPosition(49,50,[])).toContain('Rare Earth Factory')
    expect(validateBlackGoldPosition(40,40,[participant({x:42,y:40})])).toContain('Alpha')
    expect(validateBlackGoldPosition(38,40,[participant({x:42,y:40})])).toBeNull()
  })
  it('fits the full battlefield for export',()=>{expect(blackGoldExportCamera(1800,1200).zoom).toBeGreaterThan(.2)})
  it('enforces 20 active and 10 reserve slots',()=>{const active=Array.from({length:20},(_,index)=>participant({id:`a${index}`})),reserves=Array.from({length:10},(_,index)=>participant({id:`r${index}`,role:'reserve'}));expect(blackGoldRosterLimitError('active',active)).toContain('20');expect(blackGoldRosterLimitError('reserve',reserves)).toContain('10');expect(blackGoldRosterLimitError('active',active.slice(0,19))).toBeNull()})
  it('gives each base a 6 by 6 landing zone with 36 legal plots',()=>{
    expect(BLACK_GOLD_LANDING_ZONES['south-west']).toEqual({minX:0,maxX:17,minY:82,maxY:99})
    expect(BLACK_GOLD_LANDING_ZONES['north-east']).toEqual({minX:82,maxX:99,minY:0,maxY:17})
    for(const side of ['south-west','north-east'] as BlackGoldBaseSide[]){
      const slots=landingSlots(side)
      expect(slots).toHaveLength(BLACK_GOLD_LANDING_SLOTS)
      expect(new Set(slots.map(slot=>`${slot.x},${slot.y}`)).size).toBe(36)
      for(const slot of slots){
        expect(landingZoneContains(side,slot)).toBe(true)
        expect(validateBlackGoldPosition(slot.x,slot.y,[])).toBeNull()
      }
    }
    expect(landingSlots('south-west')).toContainEqual({x:1,y:98})
    expect(landingSlots('south-west')).toContainEqual({x:16,y:83})
    expect(landingSlots('north-east')).toContainEqual({x:98,y:1})
    expect(landingSlots('north-east')).toContainEqual({x:83,y:16})
  })
})
