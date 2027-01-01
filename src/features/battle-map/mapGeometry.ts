import type { MapTower } from '../../types'

export const MAP_MIN = 0
export const MAP_MAX = 999
export const TILE_WIDTH = 60
export const TILE_HEIGHT = 40

export interface MapPoint { x: number; y: number }
export interface Camera { x: number; y: number; zoom: number }
export interface FixedBuilding extends MapPoint { id: string; name: string; type: 'capital'|'turret'|'armory'; size: number }
export interface PlacementObstacle extends MapPoint { name: string; size: number }
export type TerritoryLevel=1|2|3|4|5|6
export interface TerritoryPoint extends MapPoint { id:string; name:string; level:TerritoryLevel }

const territoryPoints=(level:TerritoryLevel,name:string,points:Array<[number,number]>):TerritoryPoint[]=>{
  const unique=new Map(points.map(([x,y])=>[`${x},${y}`,{id:`territory-${level}-${x}-${y}`,name,level,x,y}]))
  return [...unique.values()]
}

export const LEVEL_1_TERRITORIES=territoryPoints(1,'Village#716',[
  [35,933],[133,939],[263,945],[653,936],[750,962],[894,960],[953,917],[953,917],
  [849,726],[961,655],[949,526],[942,397],[953,269],[843,206],[743,219],[929,164],
  [952,62],[847,29],[712,32],[581,37],[597,107],[475,134],[456,34],[343,38],
  [245,86],[210,23],[65,37],[37,190],[130,200],[31,367],[118,368],[39,483],
  [39,483],[33,641],[113,743],[254,736],[63,818],[302,831],[496,815],
  [499,944],[946,791],[102,574],
])
export const LEVEL_2_TERRITORIES=territoryPoints(2,'Town#716',[
  [194,836],[152,657],[386,926],[407,778],[596,875],[729,775],[775,885],[861,842],
  [861,842],[827,380],[853,294],[829,100],[726,132],[637,219],[368,127],[236,188],
  [126,104],[237,304],[107,295],[138,477],[869,633],
])
export const LEVEL_3_TERRITORIES=territoryPoints(3,'Chemical Plant#716',[
  [217,581],[293,656],[389,689],[600,754],[756,661],[831,547],
  [844,466],[729,300],[521,202],[400,233],[309,242],[204,409],
])
export const LEVEL_4_TERRITORIES=territoryPoints(4,'Energy Center#716',[
  [291,501],[501,680],[714,564],[702,368],[578,288],[485,294],[304,413],
])
export const LEVEL_5_TERRITORIES=territoryPoints(5,'Military Base#716',[
  [379,601],[651,668],[685,451],[381,341],
])
export const LEVEL_6_TERRITORIES=[
  ...territoryPoints(6,'Tower City#716',[[419,483]]),
  ...territoryPoints(6,'Free City#716',[[576,568]]),
  ...territoryPoints(6,'Harbour City#716',[[557,402]]),
]
export const TERRITORIES=[
  ...LEVEL_1_TERRITORIES,...LEVEL_2_TERRITORIES,...LEVEL_3_TERRITORIES,
  ...LEVEL_4_TERRITORIES,...LEVEL_5_TERRITORIES,...LEVEL_6_TERRITORIES,
]

export const CAPITAL:FixedBuilding={id:'capital',name:'Capital',type:'capital',x:496,y:494,size:15}
export const TURRETS:FixedBuilding[]=[
  {id:'turret-1',name:'Turret 1',type:'turret',x:489,y:501,size:2},
  {id:'turret-2',name:'Turret 2',type:'turret',x:489,y:487,size:2},
  {id:'turret-3',name:'Turret 3',type:'turret',x:504,y:501,size:2},
  {id:'turret-4',name:'Turret 4',type:'turret',x:504,y:487,size:2},
]
export const ARMORIES:FixedBuilding[]=[
  {id:'armory-1',name:'Armory 1',type:'armory',x:462,y:460,size:9},
  {id:'armory-2',name:'Armory 2',type:'armory',x:502,y:460,size:9},
  {id:'armory-3',name:'Armory 3',type:'armory',x:541,y:460,size:9},
  {id:'armory-4',name:'Armory 4',type:'armory',x:541,y:500,size:9},
  {id:'armory-5',name:'Armory 5',type:'armory',x:541,y:539,size:9},
  {id:'armory-6',name:'Armory 6',type:'armory',x:502,y:539,size:9},
  {id:'armory-7',name:'Armory 7',type:'armory',x:462,y:539,size:9},
  {id:'armory-8',name:'Armory 8',type:'armory',x:462,y:500,size:9},
]
export const FIXED_BUILDINGS=[CAPITAL,...TURRETS,...ARMORIES]
// The even width places the extra column east of the Capital marker.
export const CAPITAL_BLOCKED={minX:CAPITAL.x-6,maxX:CAPITAL.x+7,minY:CAPITAL.y-5,maxY:CAPITAL.y+5}
// Measured teleport coordinates refer to the center of a 3×3 player tower.
export const CAPITAL_LANDING_STRIPS: Rect[] = [
  { minX: 488, maxX: 488, minY: 488, maxY: 499 },
  { minX: 490, maxX: 502, minY: 486, maxY: 486 },
  { minX: 504, maxX: 504, minY: 488, maxY: 499 },
]

export function project(point:MapPoint,camera:Camera,width:number,height:number){
  return{x:width/2+(point.x-camera.x)*TILE_WIDTH*camera.zoom,y:height/2-(point.y-camera.y)*TILE_HEIGHT*camera.zoom}
}
export function unproject(sx:number,sy:number,camera:Camera,width:number,height:number):MapPoint{
  return{x:(sx-width/2)/(TILE_WIDTH*camera.zoom)+camera.x,y:camera.y-(sy-height/2)/(TILE_HEIGHT*camera.zoom)}
}
export function clampCoordinate(value:number){return Math.max(MAP_MIN,Math.min(MAP_MAX,Math.round(value)))}
export const isPanChord=(buttons:number)=>(buttons&3)===3
export function gridStepForZoom(zoom:number){
  if(zoom>=.55)return 1
  if(zoom>=.28)return 2
  if(zoom>=.12)return 5
  if(zoom>=.06)return 10
  if(zoom>=.025)return 25
  return 50
}

export function towerAtScreenPoint(towers:MapTower[],sx:number,sy:number,camera:Camera,width:number,height:number):MapTower|undefined{
  const halfWidth=Math.max(22,TILE_WIDTH*camera.zoom*1.5)
  const halfHeight=Math.max(22,TILE_HEIGHT*camera.zoom*1.5)
  return [...towers].reverse().find(tower=>{const point=project(tower,camera,width,height);return Math.abs(sx-point.x)<=halfWidth&&Math.abs(sy-point.y)<=halfHeight})
}

export interface Rect{minX:number;maxX:number;minY:number;maxY:number}
const footprint=(x:number,y:number,size:number):Rect=>{const half=(size-1)/2;return{minX:x-half,maxX:x+half,minY:y-half,maxY:y+half}}
export function centeredSquareFootprint(building:PlacementObstacle):Rect{
  const minX=building.x-Math.floor(building.size/2),minY=building.y-Math.floor(building.size/2)
  return{minX,maxX:minX+building.size-1,minY,maxY:minY+building.size-1}
}
export const overlaps=(a:Rect,b:Rect)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY
export function fixedBuildingFootprint(building:FixedBuilding):Rect{
  if(building.type==='capital')return CAPITAL_BLOCKED
  if(building.type==='turret')return{minX:building.x-1,maxX:building.x,minY:building.y-1,maxY:building.y}
  if(building.type==='armory')return footprint(building.x,building.y-2,building.size)
  return footprint(building.x,building.y,building.size)
}
export function validateTowerPosition(x:number,y:number,towers:MapTower[],ignoreId?:string,seasonObstacles:PlacementObstacle[]=[]):string|null{
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<1||x>998||y<1||y>998)return'Tower center must stay between X:1–998 and Y:1–998.'
  const area=footprint(x,y,3)
  const landing = CAPITAL_LANDING_STRIPS.some(strip => x >= strip.minX && x <= strip.maxX && y >= strip.minY && y <= strip.maxY)
  if(!landing && overlaps(area,CAPITAL_BLOCKED))return'This 3×3 area overlaps the Capital no-teleport zone.'
  for(const building of landing ? ARMORIES : [...TURRETS,...ARMORIES])if(overlaps(area,fixedBuildingFootprint(building)))return`This area overlaps ${building.name}.`
  for(const obstacle of seasonObstacles)if(overlaps(area,centeredSquareFootprint(obstacle)))return`This area overlaps the ${obstacle.name} no-teleport zone.`
  for(const tower of towers)if(tower.id!==ignoreId&&overlaps(area,footprint(tower.x,tower.y,3)))return`This area overlaps ${tower.name}.`
  return null
}

export function exportCamera(points:MapPoint[],width:number,height:number,territories:TerritoryPoint[]=TERRITORIES):Camera{
  const all=[...FIXED_BUILDINGS,...territories,...points]
  const projected=all.map(p=>({u:p.x*TILE_WIDTH,v:-p.y*TILE_HEIGHT}))
  const minU=Math.min(...projected.map(p=>p.u)),maxU=Math.max(...projected.map(p=>p.u)),minV=Math.min(...projected.map(p=>p.v)),maxV=Math.max(...projected.map(p=>p.v))
  const zoom=Math.max(.008,Math.min(1,(width-180)/Math.max(1,maxU-minU),(height-180)/Math.max(1,maxV-minV)))
  return{x:((minU+maxU)/2)/TILE_WIDTH,y:-((minV+maxV)/2)/TILE_HEIGHT,zoom}
}
