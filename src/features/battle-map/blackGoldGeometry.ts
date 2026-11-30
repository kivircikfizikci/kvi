import type { BlackGoldParticipant } from '../../types'

/** The battlefield is a 100 × 100 tile window inside the game map: X 450-549, Y 450-549. */
export const BGB_GRID_SIZE = 100
export const BGB_MAP_VERSION = 3
export const BGB_GAME_ORIGIN = { x: 450, y: 549 }
export const BGB_TILE_SIZE = 24
export const BGB_PARTICIPANT_SIZE = 3
export const BGB_OBJECTIVE_SIZE = 5
export const BGB_ACTIVE_LIMIT = 20
export const BGB_RESERVE_LIMIT = 10

export interface BlackGoldPoint { x:number; y:number }
export interface BlackGoldCamera { x:number; y:number; zoom:number }
export type BlackGoldObjectiveType='rare-earth'|'field-hospital'|'military-base'|'oil-refinery'|'base'
export type BlackGoldBaseSide='south-west'|'north-east'
export interface BlackGoldObjective extends BlackGoldPoint { id:string; name:string; type:BlackGoldObjectiveType }

/** Base corners as measured in game: 451/451 is the south-west base, 548/548 the north-east base. */
export const BLACK_GOLD_BASES: Record<BlackGoldBaseSide, BlackGoldPoint> = {
  'south-west': { x: 1, y: 98 },
  'north-east': { x: 98, y: 1 },
}

/** Live Black Gold Battlefield objectives, converted from in-game [X:… Y:… BG] coordinates. */
export const BLACK_GOLD_OBJECTIVES: BlackGoldObjective[] = [
  { id: 'rare-earth-factory', name: 'Rare Earth Factory', type: 'rare-earth', x: 49, y: 50 },
  { id: 'oil-refinery-west', name: 'Oil Refinery', type: 'oil-refinery', x: 6, y: 51 },
  { id: 'oil-refinery-north-west', name: 'Oil Refinery', type: 'oil-refinery', x: 27, y: 29 },
  { id: 'oil-refinery-north-east', name: 'Oil Refinery', type: 'oil-refinery', x: 67, y: 32 },
  { id: 'oil-refinery-east', name: 'Oil Refinery', type: 'oil-refinery', x: 91, y: 50 },
  { id: 'oil-refinery-south-east', name: 'Oil Refinery', type: 'oil-refinery', x: 70, y: 72 },
  { id: 'oil-refinery-south-west', name: 'Oil Refinery', type: 'oil-refinery', x: 30, y: 69 },
  { id: 'military-base-north-west', name: 'Military Base', type: 'military-base', x: 6, y: 8 },
  { id: 'military-base-south-east', name: 'Military Base', type: 'military-base', x: 91, y: 93 },
  { id: 'field-hospital-north', name: 'Field Hospital', type: 'field-hospital', x: 49, y: 14 },
  { id: 'field-hospital-south', name: 'Field Hospital', type: 'field-hospital', x: 48, y: 87 },
  { id: 'base-south-west', name: 'Base', type: 'base', x: 1, y: 98 },
  { id: 'base-north-east', name: 'Base', type: 'base', x: 98, y: 1 },
]

export interface BlackGoldRect { minX:number; maxX:number; minY:number; maxY:number }

export const BLACK_GOLD_LANDING_COLUMNS = 6
export const BLACK_GOLD_LANDING_ROWS = 6
export const BLACK_GOLD_LANDING_SLOTS = BLACK_GOLD_LANDING_COLUMNS * BLACK_GOLD_LANDING_ROWS
/** Shelters are 3 × 3 tiles, so a 6 × 6 hive block needs a 3-tile pitch. */
export const BLACK_GOLD_LANDING_PITCH = 3

/** First teleport areas beside each base: 6 × 6 shelter plots (36 buildings). */
export const BLACK_GOLD_LANDING_ZONES: Record<BlackGoldBaseSide, BlackGoldRect> = {
  'south-west': { minX: 0, maxX: 17, minY: 82, maxY: 99 },
  'north-east': { minX: 82, maxX: 99, minY: 0, maxY: 17 },
}

export function landingSlots(side: BlackGoldBaseSide): BlackGoldPoint[] {
  const slots: BlackGoldPoint[] = []
  for (let row = 0; row < BLACK_GOLD_LANDING_ROWS; row += 1) {
    for (let column = 0; column < BLACK_GOLD_LANDING_COLUMNS; column += 1) {
      slots.push({
        x: side === 'south-west' ? 1 + column * BLACK_GOLD_LANDING_PITCH : 98 - column * BLACK_GOLD_LANDING_PITCH,
        y: side === 'south-west' ? 98 - row * BLACK_GOLD_LANDING_PITCH : 1 + row * BLACK_GOLD_LANDING_PITCH,
      })
    }
  }
  return slots.sort((a, b) => {
    const center = (BGB_GRID_SIZE - 1) / 2
    const distance = (point: BlackGoldPoint) => (point.x - center) ** 2 + (point.y - center) ** 2
    return distance(a) - distance(b) || a.y - b.y || a.x - b.x
  })
}

export const landingZoneContains = (side: BlackGoldBaseSide, point: BlackGoldPoint) => {
  const zone = BLACK_GOLD_LANDING_ZONES[side]
  return point.x >= zone.minX && point.x <= zone.maxX && point.y >= zone.minY && point.y <= zone.maxY
}

export const toGamePoint = (point: BlackGoldPoint): BlackGoldPoint => ({
  x: BGB_GAME_ORIGIN.x + point.x,
  y: BGB_GAME_ORIGIN.y - point.y,
})
export const fromGamePoint = (point: BlackGoldPoint): BlackGoldPoint => ({
  x: point.x - BGB_GAME_ORIGIN.x,
  y: BGB_GAME_ORIGIN.y - point.y,
})
export const formatBlackGoldGamePoint = (point: BlackGoldPoint) => {
  const game = toGamePoint(point)
  return `X:${game.x} · Y:${game.y} BG`
}

export const footprint=(x:number,y:number,size:number):BlackGoldRect=>{const half=(size-1)/2;return{minX:x-half,maxX:x+half,minY:y-half,maxY:y+half}}
export const overlaps=(a:BlackGoldRect,b:BlackGoldRect)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY
export const projectBlackGold=(point:BlackGoldPoint,camera:BlackGoldCamera,width:number,height:number)=>({x:width/2+(point.x-camera.x)*BGB_TILE_SIZE*camera.zoom,y:height/2+(point.y-camera.y)*BGB_TILE_SIZE*camera.zoom})
export const unprojectBlackGold=(sx:number,sy:number,camera:BlackGoldCamera,width:number,height:number):BlackGoldPoint=>({x:(sx-width/2)/(BGB_TILE_SIZE*camera.zoom)+camera.x,y:(sy-height/2)/(BGB_TILE_SIZE*camera.zoom)+camera.y})
export const clampBlackGoldCoordinate=(value:number)=>Math.max(1,Math.min(BGB_GRID_SIZE-2,Math.round(value)))

export function participantAtScreenPoint(participants:BlackGoldParticipant[],sx:number,sy:number,camera:BlackGoldCamera,width:number,height:number){
  const radius=Math.max(19,BGB_TILE_SIZE*camera.zoom*1.7)
  let nearest: BlackGoldParticipant | undefined
  let bestDistance = radius
  for (const participant of participants) {
    if (participant.x === undefined || participant.y === undefined) continue
    const point = projectBlackGold({ x: participant.x, y: participant.y }, camera, width, height)
    const distance = Math.hypot(sx - point.x, sy - point.y)
    if (distance <= bestDistance) {
      nearest = participant
      bestDistance = distance
    }
  }
  return nearest
}

export function validateBlackGoldPosition(x:number,y:number,participants:BlackGoldParticipant[],ignoreId?:string):string|null{
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<1||x>BGB_GRID_SIZE-2||y<1||y>BGB_GRID_SIZE-2)return`Shelter center must stay between 1 and ${BGB_GRID_SIZE-2}.`
  const area=footprint(x,y,BGB_PARTICIPANT_SIZE)
  // The base marker identifies the corner landing area; it is not a shelter-blocking objective.
  for(const objective of BLACK_GOLD_OBJECTIVES)if(objective.type!=='base'&&overlaps(area,footprint(objective.x,objective.y,BGB_OBJECTIVE_SIZE)))return`This plot overlaps ${objective.name}.`
  for(const participant of participants)if(participant.id!==ignoreId&&participant.x!==undefined&&participant.y!==undefined&&overlaps(area,footprint(participant.x,participant.y,BGB_PARTICIPANT_SIZE)))return`This plot overlaps ${participant.name}.`
  return null
}

export function validateOpeningPosition(side:BlackGoldBaseSide,x:number,y:number,participants:BlackGoldParticipant[],ignoreId?:string):string|null{
  const baseError=validateBlackGoldPosition(x,y,participants,ignoreId)
  if(baseError)return baseError
  if(!landingZoneContains(side,{x,y}))return'Opening positions must stay inside your 6 × 6 landing zone.'
  return null
}

export function blackGoldRosterLimitError(role:BlackGoldParticipant['role'],participants:BlackGoldParticipant[]):string|null{
  const limit=role==='active'?BGB_ACTIVE_LIMIT:BGB_RESERVE_LIMIT,count=participants.filter(participant=>participant.role===role).length
  return count>=limit?`${role==='active'?'Active roster':'Reserve list'} is limited to ${limit}.`:null
}

export function blackGoldExportCamera(width:number,height:number):BlackGoldCamera{
  const world=(BGB_GRID_SIZE+4)*BGB_TILE_SIZE
  return{x:(BGB_GRID_SIZE-1)/2,y:(BGB_GRID_SIZE-1)/2,zoom:Math.min((width-100)/world,(height-100)/world)}
}
