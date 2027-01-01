import { describe,expect,it } from 'vitest'
import type { MapTower } from '../../types'
import { ARMORIES,CAPITAL,CAPITAL_BLOCKED,LEVEL_1_TERRITORIES,LEVEL_2_TERRITORIES,LEVEL_3_TERRITORIES,LEVEL_4_TERRITORIES,LEVEL_5_TERRITORIES,LEVEL_6_TERRITORIES,TERRITORIES,centeredSquareFootprint,fixedBuildingFootprint,gridStepForZoom,isPanChord,project,TILE_HEIGHT,TILE_WIDTH,towerAtScreenPoint,TURRETS,unproject,validateTowerPosition } from './mapGeometry'

describe('battle map geometry',()=>{
 it('uses the measured 2×2 bounds for each turret',()=>{
  expect(TURRETS.map(fixedBuildingFootprint)).toEqual([
   {minX:488,maxX:489,minY:500,maxY:501},
   {minX:488,maxX:489,minY:486,maxY:487},
   {minX:503,maxX:504,minY:500,maxY:501},
   {minX:503,maxX:504,minY:486,maxY:487},
  ])
  expect(validateTowerPosition(505,485,[])).toContain('Turret 4')
  expect(validateTowerPosition(505,484,[])).toBeNull()
 })
 it('rejects all 37 centers whose outer tiles cross the Capital boundary',()=>{
  for (let y = 488; y <= 499; y++) {
   expect(validateTowerPosition(488,y,[])).toContain('no-teleport')
   expect(validateTowerPosition(504,y,[])).toContain('no-teleport')
  }
  for (let x = 490; x <= 502; x++) expect(validateTowerPosition(x,486,[])).toContain('no-teleport')
  for (const [x,y] of [[487,494],[505,494],[496,485]]) {
   expect(validateTowerPosition(x,y,[])).toBeNull()
  }
  for (const [x,y] of [[488,487],[488,500],[504,487],[504,500],[489,486],[503,486],[496,500],[489,494],[503,494],[496,488]]) {
   expect(validateTowerPosition(x,y,[])).not.toBeNull()
  }
  expect(validateTowerPosition(496,501,[])).toContain('no-teleport')
  expect(validateTowerPosition(496,487,[])).toContain('no-teleport')
  expect(validateTowerPosition(496,502,[])).toContain('no-teleport')
  expect(validateTowerPosition(496,503,[])).toBeNull()
 })
 it('uses compact 60 by 40 pixel tiles at maximum zoom',()=>{expect({width:TILE_WIDTH,height:TILE_HEIGHT}).toEqual({width:60,height:40})})
 it('places the Capital marker at X:496 Y:494',()=>{expect(CAPITAL).toMatchObject({x:496,y:494})})
 it('round-trips map coordinates with Y increasing upward',()=>{const camera={x:496,y:496,zoom:1};const screen=project({x:504,y:487},camera,1200,800);const point=unproject(screen.x,screen.y,camera,1200,800);expect(point.x).toBeCloseTo(504);expect(point.y).toBeCloseTo(487);expect(project({x:462,y:539},camera,1200,800).y).toBeLessThan(project({x:462,y:460},camera,1200,800).y)})
 it('blocks the Capital no-teleport zone',()=>{expect(validateTowerPosition(496,496,[])).toContain('no-teleport')})
 it('uses a 15 by 15 Capital zone',()=>{expect(CAPITAL_BLOCKED).toEqual({minX:489,maxX:503,minY:487,maxY:501})})
 it('anchors turret footprints to the left and below their top-right coordinate',()=>{expect(fixedBuildingFootprint(TURRETS[0])).toEqual({minX:488,maxX:489,minY:500,maxY:501});expect(validateTowerPosition(487,499,[])).toContain('Turret 1');expect(validateTowerPosition(486,499,[])).toBeNull()})
 it('shifts armory blocked footprints two coordinates downward',()=>{expect(fixedBuildingFootprint(ARMORIES[0])).toEqual({minX:458,maxX:466,minY:454,maxY:462});expect(validateTowerPosition(462,453,[])).toContain('Armory 1');expect(validateTowerPosition(462,464,[])).toBeNull()})
 it('blocks overlapping 3x3 towers',()=>{const tower:MapTower={id:'a',name:'Alpha',x:520,y:520,color:'#60a5fa',createdAt:'x',updatedAt:'x'};expect(validateTowerPosition(522,520,[tower])).toContain('Alpha');expect(validateTowerPosition(524,520,[tower])).toBeNull()})
 it('blocks the exact 5 by 5 Merchant Guild building footprint',()=>{const guild={name:'Merchant Guild#716',x:535,y:748,size:5};expect(centeredSquareFootprint(guild)).toEqual({minX:533,maxX:537,minY:746,maxY:750});expect(validateTowerPosition(535,748,[],undefined,[guild])).toContain('no-teleport');expect(validateTowerPosition(540,748,[],undefined,[guild])).toBeNull()})
 it('keeps player towers easy to grab at distant zoom levels',()=>{const tower:MapTower={id:'a',name:'Alpha',x:520,y:520,color:'#60a5fa',createdAt:'x',updatedAt:'x'},camera={x:520,y:520,zoom:.05};expect(towerAtScreenPoint([tower],621,421,camera,1200,800)?.id).toBe('a');expect(towerAtScreenPoint([tower],623,423,camera,1200,800)).toBeUndefined()})
 it('only pans with primary and secondary mouse buttons together',()=>{expect(isPanChord(1)).toBe(false);expect(isPanChord(2)).toBe(false);expect(isPanChord(3)).toBe(true)})
 it('keeps the coordinate grid readable at every zoom level',()=>{expect([.008,.025,.06,.12,.28,.55].map(gridStepForZoom)).toEqual([50,25,10,5,2,1])})
 it('deduplicates and stores all measured territory points',()=>{
  expect([LEVEL_1_TERRITORIES.length,LEVEL_2_TERRITORIES.length,LEVEL_3_TERRITORIES.length,LEVEL_4_TERRITORIES.length,LEVEL_5_TERRITORIES.length,LEVEL_6_TERRITORIES.length]).toEqual([40,20,12,7,4,3])
  expect(TERRITORIES).toHaveLength(86)
  expect(LEVEL_1_TERRITORIES).toContainEqual(expect.objectContaining({name:'Village#716',x:953,y:917,level:1}))
  expect(LEVEL_1_TERRITORIES).toEqual(expect.arrayContaining([
   expect.objectContaining({name:'Village#716',x:499,y:944,level:1}),
   expect.objectContaining({name:'Village#716',x:946,y:791,level:1}),
   expect.objectContaining({name:'Village#716',x:102,y:574,level:1}),
  ]))
  expect(LEVEL_2_TERRITORIES).toContainEqual(expect.objectContaining({name:'Town#716',x:861,y:842,level:2}))
  expect(LEVEL_2_TERRITORIES).toContainEqual(expect.objectContaining({name:'Town#716',x:869,y:633,level:2}))
  expect(LEVEL_3_TERRITORIES).toContainEqual(expect.objectContaining({name:'Chemical Plant#716',x:600,y:754,level:3}))
  expect(LEVEL_4_TERRITORIES).toContainEqual(expect.objectContaining({name:'Energy Center#716',x:485,y:294,level:4}))
  expect(LEVEL_5_TERRITORIES).toContainEqual(expect.objectContaining({name:'Military Base#716',x:685,y:451,level:5}))
  expect(LEVEL_6_TERRITORIES).toEqual(expect.arrayContaining([
   expect.objectContaining({name:'Tower City#716',x:419,y:483,level:6}),
   expect.objectContaining({name:'Free City#716',x:576,y:568,level:6}),
   expect.objectContaining({name:'Harbour City#716',x:557,y:402,level:6}),
  ]))
  expect(new Set(TERRITORIES.map(point=>`${point.level}:${point.x},${point.y}`)).size).toBe(86)
 })
})
