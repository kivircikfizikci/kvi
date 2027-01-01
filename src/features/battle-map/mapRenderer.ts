import type { MapTower, TerritoryBoundary } from '../../types'
import { formatPower } from '../../utils/format'
import { ARMORIES, CAPITAL, CAPITAL_BLOCKED, TERRITORIES, type Camera, type MapPoint, type Rect, type TerritoryPoint, centeredSquareFootprint, clampCoordinate, fixedBuildingFootprint, gridStepForZoom, MAP_MAX, MAP_MIN, project, TILE_HEIGHT, TILE_WIDTH, TURRETS, unproject } from './mapGeometry'
import { chamberBounds, type HiveAreaChange } from './hiveLayout'
import { SHIELD_ZONE_OUTLINE } from './shieldZone'
import { centeredCellBounds, cellsToRuns } from './territoryBoundaries'
import { mapBuildingImage, territoryAssetKey, territoryDisplayName, type MapBuildingAssetKey } from './mapBuildingAssets'
import type { MapSeasonStructure } from './mapSeasons'

type RenderTower = MapTower & { totalPower?: number; departed?: boolean }

interface RenderOptions {
  selectedId?: string | null
  pointer?: MapPoint | null
  exportMode?: boolean
  exportTextScale?: number
  defense?: Rect
  territories?: TerritoryPoint[]
  structures?: MapSeasonStructure[]
  fixedBuildingAssets?: { capital?: MapBuildingAssetKey }
  capitalOwner?: TerritoryBoundary['owner']
  goldSandRates?: Record<number, number>
  territoryBoundaries?: TerritoryBoundary[]
  territoryEditor?: { territoryId: string; cells: MapPoint[]; cellSize: number; active: boolean }
  hive?: { bounds: Rect; chamber: MapPoint; preview?: HiveAreaChange; chamberPreview?: MapPoint; invalidChamber?: boolean; invalidShelter?: MapPoint; editing?: boolean; showPower?: boolean }
}
const polygon=(ctx:CanvasRenderingContext2D,points:{x:number;y:number}[])=>{ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath()}
function drawScaledLabel(ctx:CanvasRenderingContext2D,point:MapPoint,scale:number,draw:(localPoint:MapPoint)=>void){
  if(scale===1){draw(point);return}
  ctx.save();ctx.translate(point.x,point.y);ctx.scale(scale,scale);draw({x:0,y:0});ctx.restore()
}
function area(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,minX:number,maxX:number,minY:number,maxY:number,fill:string,stroke:string){const points=[{x:minX-.5,y:minY-.5},{x:maxX+.5,y:minY-.5},{x:maxX+.5,y:maxY+.5},{x:minX-.5,y:maxY+.5}].map(p=>project(p,camera,w,h));polygon(ctx,points);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke()}
export function drawMapLabel(ctx:CanvasRenderingContext2D,x:number,y:number,title:string,subtitle:string,accent:string){ctx.save();ctx.font='700 13px Inter, system-ui, sans-serif';const width=Math.max(ctx.measureText(title).width,ctx.measureText(subtitle).width)+22;const left=x-width/2,top=y;ctx.fillStyle='rgba(8,12,18,.9)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(left,top,width,40,6);ctx.fill();ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#f3f6fb';ctx.fillText(title,x,top+16);ctx.font='11px Inter, system-ui, sans-serif';ctx.fillStyle='#9daabc';ctx.fillText(subtitle,x,top+31);ctx.restore()}
function marker(ctx:CanvasRenderingContext2D,x:number,y:number,type:'capital'|'turret'|'armory'|'tower',color:string,scale:number){ctx.save();ctx.translate(x,y);ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=10;ctx.shadowOffsetY=5;const r=(type==='capital'?28:type==='armory'?19:type==='turret'?16:18)*scale;ctx.fillStyle=color;ctx.strokeStyle=type==='capital'?'#ffe8a0':'rgba(255,255,255,.75)';ctx.lineWidth=2;if(type==='capital'){ctx.beginPath();for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;const px=Math.cos(a)*r,py=Math.sin(a)*r;i?ctx.lineTo(px,py):ctx.moveTo(px,py)}ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#161b22';ctx.fillRect(-r*.45,-r*.2,r*.9,r*.72);ctx.fillStyle='#ffd76d';ctx.fillRect(-r*.12,-r*.72,r*.24,r*.52)}else if(type==='armory'){ctx.beginPath();ctx.rect(-r*.72,-r*.55,r*1.44,r*1.1);ctx.fill();ctx.stroke();ctx.fillRect(-r*.42,-r*.92,r*.25,r*.38);ctx.fillRect(r*.17,-r*.92,r*.25,r*.38);ctx.fillStyle='rgba(8,15,24,.5)';ctx.fillRect(-r*.17,-r*.18,r*.34,r*.73)}else if(type==='turret'){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#18202a';ctx.fillRect(-r*.18,-r*.9,r*.36,r*1.8);ctx.fillRect(-r*.9,-r*.18,r*1.8,r*.36)}else{ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.82,r*.72);ctx.lineTo(-r*.82,r*.72);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='rgba(255,255,255,.8)';ctx.beginPath();ctx.arc(0,r*.05,r*.2,0,Math.PI*2);ctx.fill()}ctx.restore()}
const contentBoundsCache=new WeakMap<HTMLImageElement,{x:number;y:number;width:number;height:number}>()
function imageContentBounds(image:HTMLImageElement){
  const cached=contentBoundsCache.get(image)
  if(cached)return cached
  const width=image.naturalWidth,height=image.naturalHeight
  let bounds={x:0,y:0,width,height}
  if(typeof document!=='undefined'){
    try{
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      if(ctx){
        ctx.drawImage(image,0,0)
        const data=ctx.getImageData(0,0,width,height).data
        let minX=width,minY=height,maxX=-1,maxY=-1
        for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2){if(data[(y*width+x)*4+3]>16){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}}
        if(maxX>=minX&&maxY>=minY)bounds={x:minX,y:minY,width:maxX-minX+1,height:maxY-minY+1}
      }
    }catch{}
  }
  contentBoundsCache.set(image,bounds)
  return bounds
}
function drawBuildingSprite(ctx:CanvasRenderingContext2D,point:MapPoint,key:MapBuildingAssetKey,size:number){
  const image=mapBuildingImage(key)
  if(!image)return false
  const content=imageContentBounds(image),fit=Math.min(size/content.width,size/content.height)
  const drawWidth=content.width*fit,drawHeight=content.height*fit
  const left=point.x-drawWidth/2,top=point.y-drawHeight*.66
  ctx.save();ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=Math.max(3,size*.08);ctx.shadowOffsetY=Math.max(2,size*.05)
  ctx.drawImage(image,content.x,content.y,content.width,content.height,left,top,drawWidth,drawHeight)
  ctx.restore();return true
}
function drawLevelGem(ctx:CanvasRenderingContext2D,left:number,top:number,size:number,text:string,fontSize?:number){
  const scale=size/18
  ctx.save();ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=3*scale;ctx.shadowOffsetY=1.5*scale
  ctx.fillStyle='#efa23d';ctx.strokeStyle='#ffe2a2';ctx.lineWidth=Math.max(1,1.2*scale);ctx.beginPath()
  ctx.moveTo(left+size/2,top);ctx.lineTo(left+size,top+3*scale);ctx.lineTo(left+size-2*scale,top+size-3*scale);ctx.lineTo(left+size/2,top+size+2*scale);ctx.lineTo(left+2*scale,top+size-3*scale);ctx.lineTo(left,top+3*scale);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.fillStyle='#fff8e8';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`900 ${fontSize??Math.max(8,10*scale)}px Inter, system-ui`;ctx.fillText(text,left+size/2,top+size/2)
  ctx.restore()
}
function levelBadgeScale(zoom:number){return Math.max(.9,Math.min(1.2,zoom/.025))}
function drawLevelGemOnly(ctx:CanvasRenderingContext2D,point:MapPoint,badgeText:string,zoom:number){
  const size=18*levelBadgeScale(zoom)
  drawLevelGem(ctx,point.x-size/2,point.y-size/2,size,badgeText)
}
function drawLevelBadgeOnly(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,zoom:number){
  drawLevelGemOnly(ctx,point,String(territory.level),zoom)
}
function drawLowZoomTerritoryBadge(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,boundary:TerritoryBoundary|undefined,zoom:number){
  const owner=boundary?.owner
  if(!owner?.tag){drawLevelBadgeOnly(ctx,point,territory,zoom);return}
  drawBandBadge(ctx,point,String(territory.level),`[${owner.tag}]`,owner.color??'#9c744c','#ff8b76',zoom)
}
function drawBandBadge(ctx:CanvasRenderingContext2D,point:MapPoint,badgeText:string,label:string,accent:string,titleColor:string,zoom:number){
  const scale=levelBadgeScale(zoom),badge=18*scale,height=18*scale,fontSize=Math.max(7,9*scale)
  ctx.save();ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`
  const labelWidth=Math.max(28,Math.min(112*scale,ctx.measureText(label).width+12*scale)),left=point.x-(badge+labelWidth)/2,top=point.y-height/2
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=3*scale;ctx.shadowOffsetY=1.5*scale
  drawLevelGem(ctx,left,top,badge,badgeText,Math.max(8,10*scale))
  const boxLeft=left+badge-1;ctx.fillStyle='rgba(45,32,20,.91)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(boxLeft,top+1*scale,labelWidth,height-1*scale,3*scale);ctx.fill();ctx.stroke()
  ctx.fillStyle=titleColor;ctx.textAlign='left';ctx.textBaseline='middle';ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`;ctx.fillText(label,boxLeft+6*scale,top+height*.67,labelWidth-10*scale)
  ctx.restore()
}
function drawNameLabel(ctx:CanvasRenderingContext2D,point:MapPoint,label:string,accent:string,zoom:number){
  const scale=levelBadgeScale(zoom),height=18*scale,fontSize=Math.max(7,9*scale)
  ctx.save();ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`
  const width=Math.max(28,Math.min(160*scale,ctx.measureText(label).width+14*scale)),left=point.x-width/2,top=point.y-height/2
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=3*scale;ctx.shadowOffsetY=1.5*scale
  ctx.fillStyle='rgba(45,32,20,.91)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(left,top,width,height,3*scale);ctx.fill();ctx.stroke()
  ctx.fillStyle='#f4eee5';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`;ctx.fillText(label,point.x,top+height*.55,width-8*scale)
  ctx.restore()
}
function drawPlaceLabel(ctx:CanvasRenderingContext2D,point:MapPoint,badgeText:string,title:string,subtitle:string|undefined,accent:string,titleColor:string,zoom:number){
  const compact=zoom<.13,scale=Math.max(.78,Math.min(1.4,zoom/.11)),primaryFont=(compact?10:11)*scale,secondaryFont=9*scale
  ctx.save();ctx.font=`800 ${primaryFont}px Inter, system-ui, sans-serif`
  const titleWidth=ctx.measureText(title).width
  const subWidth=!compact&&subtitle?(ctx.font=`700 ${secondaryFont}px Inter, system-ui, sans-serif`,ctx.measureText(subtitle).width):0
  const labelWidth=Math.max(42*scale,Math.min(190*scale,Math.max(titleWidth,subWidth)+18*scale)),height=(!compact&&subtitle?34:24)*scale
  const badge=height+2,left=point.x-(labelWidth+badge)/2,top=point.y+8
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=5;ctx.shadowOffsetY=2
  drawLevelGem(ctx,left,top,badge,badgeText,(compact?11:13)*scale)
  const boxLeft=left+badge-2;ctx.fillStyle='rgba(42,31,20,.92)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(boxLeft,top+1,labelWidth,height,4);ctx.fill();ctx.stroke()
  ctx.textAlign='left';ctx.fillStyle=titleColor;ctx.font=`800 ${primaryFont}px Inter, system-ui, sans-serif`;ctx.fillText(title,boxLeft+9*scale,top+(compact||!subtitle?16:14)*scale,labelWidth-14*scale)
  if(!compact&&subtitle){ctx.fillStyle='#d9dee7';ctx.font=`700 ${secondaryFont}px Inter, system-ui, sans-serif`;ctx.fillText(subtitle,boxLeft+9*scale,top+28*scale,labelWidth-14*scale)}
  ctx.restore()
}
function territoryMarker(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,zoom:number,ownerColor?:string){
  const color=ownerColor??'#929aa4',radius=Math.max(4,Math.min(10,zoom*80))
  ctx.save();ctx.translate(point.x,point.y);ctx.shadowColor='rgba(0,0,0,.65)';ctx.shadowBlur=5;ctx.shadowOffsetY=2
  ctx.fillStyle=color;ctx.strokeStyle='rgba(255,255,255,.82)';ctx.lineWidth=1.5;ctx.beginPath()
  if(territory.level===1)ctx.arc(0,0,radius,0,Math.PI*2)
  else{ctx.moveTo(0,-radius);ctx.lineTo(radius,0);ctx.lineTo(0,radius);ctx.lineTo(-radius,0);ctx.closePath()}
  ctx.fill();ctx.stroke();ctx.fillStyle='#10151e';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${Math.max(7,radius)}px Inter, system-ui`;ctx.fillText(String(territory.level),0,.5);ctx.restore()
}
function drawCompactTerritoryBadge(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,boundary:TerritoryBoundary|undefined,zoom:number,tagOnly=false){
  const owner=boundary?.owner,city=territoryDisplayName(territory)
  const label=owner?(tagOnly&&owner.tag?`[${owner.tag}]`:`${owner.tag?`[${owner.tag}] `:''}${owner.name}`):city
  drawBandBadge(ctx,point,String(territory.level),label,owner?.color??'#9c744c',owner?'#ff8b76':'#f4eee5',zoom)
}
function drawTerritoryLabel(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,boundary:TerritoryBoundary|undefined,zoom:number,tagOnly=false,goldSandRate?:number){
  const city=territoryDisplayName(territory),owner=boundary?.owner,compact=zoom<.13
  const ownerPrefix=owner?.tag?`[${owner.tag}] `:''
  const title=owner?(tagOnly&&owner.tag?`[${owner.tag}]`:compact?`${ownerPrefix}${city}`:`${ownerPrefix}${owner.name}`):city
  const income=goldSandRate?`+${goldSandRate.toLocaleString()} Gold Sand/h`:undefined
  const subtitle=owner&&(!compact||tagOnly)?`${city}${income?` · ${income}`:''}`:income
  drawPlaceLabel(ctx,point,String(territory.level),title,subtitle,owner?.color??'#d7983f',owner?'#ff765e':'#f5f0e8',zoom)
}
function drawFixedBuildingLabel(ctx:CanvasRenderingContext2D,point:MapPoint,name:string,type:'capital'|'armory',accent:string,zoom:number,exportMode=false,owner?:TerritoryBoundary['owner']){
  if(type==='armory'){
    if(exportMode||zoom<.045)return
    drawNameLabel(ctx,point,name,accent,zoom)
    return
  }
  if(zoom<MIN_SPRITE_ZOOM&&!exportMode){drawLevelGemOnly(ctx,point,'7',zoom);return}
  const tag=owner?.tag?`[${owner.tag}]`:undefined
  if(zoom<.055)drawBandBadge(ctx,point,'7',tag??name,owner?.color??accent,'#f4eee5',zoom)
  else drawPlaceLabel(ctx,point,'7',owner?(exportMode&&tag?tag:`${tag??''} ${owner.name}`.trim()):name,
    undefined,owner?.color??accent,'#f5f0e8',zoom)
}
const MIN_SPRITE_ZOOM=.025
const ICON_BADGE_HEIGHT=18
function iconZoomGrowth(zoom:number){
  return Math.pow(Math.max(zoom,MIN_SPRITE_ZOOM)/MIN_SPRITE_ZOOM,.55)
}
function territorySpriteWidth(territory:TerritoryPoint,zoom:number){
  void territory
  return structureSpriteWidth(zoom)
}
export function fixedSpriteWidth(type:'capital'|'armory'|'turret',zoom:number){
  const factor=type==='capital'?2.2:type==='armory'?2:.75
  const maximum=type==='capital'?240:type==='armory'?190:56
  return Math.min(maximum,ICON_BADGE_HEIGHT*levelBadgeScale(zoom)*factor*iconZoomGrowth(zoom))
}
function structureSpriteWidth(zoom:number){
  return Math.min(190,36*levelBadgeScale(zoom)*iconZoomGrowth(zoom))
}
function drawTerritoryBoundary(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,boundary:TerritoryBoundary,selected:boolean,anchors:BoundaryAnchors,territories:TerritoryPoint[]){
  const territory=territories.find(item=>item.id===boundary.territoryId)
  if(!territory)return
  const color=boundary.owner?.color??'#9aa3ad'
  if(boundary.runs?.length&&boundary.cellSize){
    drawTerritoryRuns(ctx,camera,w,h,boundary.runs,boundary.cellSize,color,selected,boundary.cellAnchor==='center',anchors)
    return
  }
  if(boundary.cells?.length&&boundary.cellSize){
    const centered=boundary.cellAnchor==='center'
    if(!selected&&boundaryZoomStyle(camera.zoom)==='smooth')
      drawTerritoryRuns(ctx,camera,w,h,cellsToRuns(boundary.cells,boundary.cellSize),boundary.cellSize,color,false,centered,anchors)
    else
      drawTerritoryCells(ctx,camera,w,h,boundary.cells,boundary.cellSize,color,selected,centered)
    return
  }
  if(!boundary.points||boundary.points.length<3)return
  polygon(ctx,boundary.points.map(point=>project(point,camera,w,h)))
  ctx.fillStyle=`${color}${selected?'34':'22'}`;ctx.fill()
  ctx.strokeStyle=selected?'#ffd195':`${color}c8`;ctx.lineWidth=selected?2.5:1.4;ctx.stroke()
}

function uncoveredRunSegments(x1:number,x2:number,covers:{x1:number;x2:number}[],cellSize:number){
  let segments=[{x1,x2}]
  for(const cover of covers){
    segments=segments.flatMap(segment=>{
      if(cover.x2<segment.x1||cover.x1>segment.x2)return[segment]
      const next:{x1:number;x2:number}[]=[]
      if(cover.x1>segment.x1)next.push({x1:segment.x1,x2:cover.x1-cellSize})
      if(cover.x2<segment.x2)next.push({x1:cover.x2+cellSize,x2:segment.x2})
      return next
    })
  }
  return segments
}
function runBoundaryEdges(runs:{y:number;x1:number;x2:number}[],cellSize:number,centered:boolean){
  const byY=new Map<number,{x1:number;x2:number}[]>()
  for(const run of runs)byY.set(run.y,[...(byY.get(run.y)??[]),run])
  const offset=centered?cellSize/2:0,edges:BoundaryEdge[]=[]
  for(const run of runs){
    const left=run.x1-offset,right=run.x2+cellSize-offset,top=run.y-offset,bottom=run.y+cellSize-offset
    edges.push([{x:left,y:top},{x:left,y:bottom}],[{x:right,y:top},{x:right,y:bottom}])
    for(const segment of uncoveredRunSegments(run.x1,run.x2,byY.get(run.y-cellSize)??[],cellSize))edges.push([{x:segment.x1-offset,y:top},{x:segment.x2+cellSize-offset,y:top}])
    for(const segment of uncoveredRunSegments(run.x1,run.x2,byY.get(run.y+cellSize)??[],cellSize))edges.push([{x:segment.x1-offset,y:bottom},{x:segment.x2+cellSize-offset,y:bottom}])
  }
  return edges
}

type BoundaryEdge=[MapPoint,MapPoint]
const runLoopCache=new WeakMap<object,Map<string,MapPoint[][]>>()
const runFillPathCache=new WeakMap<object,Map<string,Path2D>>()
const pointKey=(point:MapPoint)=>`${point.x},${point.y}`
function traceBoundaryLoops(edges:BoundaryEdge[]){
  const links=new Map<string,number[]>()
  edges.forEach((edge,index)=>edge.forEach(point=>links.set(pointKey(point),[...(links.get(pointKey(point))??[]),index])))
  const used=new Set<number>(),loops:MapPoint[][]=[]
  for(let seed=0;seed<edges.length;seed++){
    if(used.has(seed))continue
    used.add(seed)
    const [first,next]=edges[seed],points=[first,next]
    let current=next
    while(pointKey(current)!==pointKey(first)){
      const candidate=(links.get(pointKey(current))??[]).find(index=>!used.has(index))
      if(candidate==null)break
      used.add(candidate)
      const edge=edges[candidate],following=pointKey(edge[0])===pointKey(current)?edge[1]:edge[0]
      points.push(following);current=following
      if(points.length>edges.length+2)break
    }
    if(points.length>=4&&pointKey(points.at(-1)!)===pointKey(first))loops.push(points.slice(0,-1))
  }
  return loops
}
export type BoundaryAnchors={points:Set<string>;signature:string}
const anchorCache=new WeakMap<object,BoundaryAnchors>()
function normalizedEdgeKey(edge:BoundaryEdge){
  const first=pointKey(edge[0]),second=pointKey(edge[1])
  return first<second?`${first}|${second}`:`${second}|${first}`
}
function buildVertexIndex(vertices:Map<string,MapPoint>){
  const byX=new Map<number,number[]>(),byY=new Map<number,number[]>()
  for(const point of vertices.values()){
    const xs=byX.get(point.x)
    if(xs)xs.push(point.y);else byX.set(point.x,[point.y])
    const ys=byY.get(point.y)
    if(ys)ys.push(point.x);else byY.set(point.y,[point.x])
  }
  for(const values of byX.values())values.sort((a,b)=>a-b)
  for(const values of byY.values())values.sort((a,b)=>a-b)
  return{byX,byY}
}
function splitBoundaryEdge([a,b]:BoundaryEdge,index:{byX:Map<number,number[]>;byY:Map<number,number[]>}):BoundaryEdge[]{
  if(a.x!==b.x&&a.y!==b.y)return[[a,b]]
  if(a.y===b.y){
    const minX=Math.min(a.x,b.x),maxX=Math.max(a.x,b.x)
    const cuts=(index.byY.get(a.y)??[]).filter(x=>x>minX&&x<maxX)
    const xs=[minX,...cuts,maxX]
    return xs.slice(1).map((x,item)=>[{x:xs[item],y:a.y},{x,y:a.y}])
  }
  const minY=Math.min(a.y,b.y),maxY=Math.max(a.y,b.y)
  const cuts=(index.byX.get(a.x)??[]).filter(y=>y>minY&&y<maxY)
  const ys=[minY,...cuts,maxY]
  return ys.slice(1).map((y,item)=>[{x:a.x,y:ys[item]},{x:a.x,y}])
}
export function computeBoundaryAnchors(boundaries:TerritoryBoundary[]):BoundaryAnchors{
  const edges=new Map<string,BoundaryEdge>(),vertices=new Map<string,MapPoint>()
  for(const boundary of boundaries){
    if(!boundary.cellSize)continue
    const runs=boundary.runs?.length?boundary.runs:boundary.cells?.length?cellsToRuns(boundary.cells,boundary.cellSize):null
    if(!runs?.length)continue
    for(const edge of runBoundaryEdges(runs,boundary.cellSize,boundary.cellAnchor==='center')){
      const key=normalizedEdgeKey(edge)
      if(!edges.has(key))edges.set(key,edge)
      for(const point of edge)vertices.set(pointKey(point),point)
    }
  }
  const index=buildVertexIndex(vertices),split=new Map<string,BoundaryEdge>()
  for(const edge of edges.values())for(const part of splitBoundaryEdge(edge,index))split.set(normalizedEdgeKey(part),part)
  const degree=new Map<string,number>()
  for(const [a,b] of split.values()){
    degree.set(pointKey(a),(degree.get(pointKey(a))??0)+1)
    degree.set(pointKey(b),(degree.get(pointKey(b))??0)+1)
  }
  const points=new Set<string>()
  for(const [key,count] of degree){
    const [x,y]=key.split(',').map(Number)
    if(count>=3||count===1||x<=MAP_MIN||x>=MAP_MAX||y<=MAP_MIN||y>=MAP_MAX)points.add(key)
  }
  return{points,signature:[...points].sort().join(';')}
}
function boundaryAnchors(boundaries:TerritoryBoundary[]){
  const cached=anchorCache.get(boundaries)
  if(cached)return cached
  const computed=computeBoundaryAnchors(boundaries)
  anchorCache.set(boundaries,computed)
  return computed
}
export function boundaryZoomStyle(zoom:number):'exact'|'smooth'{
  return zoom>=.1?'exact':'smooth'
}
export const SMOOTH_BOUNDARY_SPACING=4
function resampleSegment(points:MapPoint[],spacing:number){
  if(points.length<2||spacing<=0)return points.slice()
  const reverse=pointKey(points[0])>pointKey(points[points.length-1])
  const source=reverse?[...points].reverse():points
  const sampled:MapPoint[]=[source[0]]
  let carry=0
  for(let index=1;index<source.length;index++){
    const from=source[index-1],to=source[index]
    const length=Math.hypot(to.x-from.x,to.y-from.y)
    if(length<=0)continue
    let travelled=0
    while(carry+length-travelled>=spacing){
      travelled+=spacing-carry
      const ratio=travelled/length
      sampled.push({x:from.x+(to.x-from.x)*ratio,y:from.y+(to.y-from.y)*ratio})
      carry=0
    }
    carry+=length-travelled
  }
  const end=source[source.length-1],last=sampled[sampled.length-1]
  if(Math.hypot(end.x-last.x,end.y-last.y)>1e-9)sampled.push(end)
  return reverse?sampled.reverse():sampled
}
function resampleClosedLoop(points:MapPoint[],spacing:number){
  const sampled=resampleSegment([...points,points[0]],spacing)
  sampled.pop()
  return sampled.length>=3?sampled:points
}
function insertAnchorVertices(points:MapPoint[],anchors:Set<string>){
  if(!anchors.size)return points
  const byRow=new Map<number,number[]>(),byColumn=new Map<number,number[]>()
  for(const key of anchors){
    const [x,y]=key.split(',').map(Number)
    const row=byRow.get(y)
    if(row)row.push(x);else byRow.set(y,[x])
    const column=byColumn.get(x)
    if(column)column.push(y);else byColumn.set(x,[y])
  }
  for(const values of byRow.values())values.sort((a,b)=>a-b)
  for(const values of byColumn.values())values.sort((a,b)=>a-b)
  // Another territory's junction can land in the middle of a long straight edge.
  // Insert those anchors as vertices so every loop splits into the same chains.
  const result:MapPoint[]=[]
  for(let index=0;index<points.length;index++){
    const from=points[index],to=points[(index+1)%points.length]
    result.push(from)
    if(from.y===to.y&&from.x!==to.x){
      const minX=Math.min(from.x,to.x),maxX=Math.max(from.x,to.x)
      const cuts=(byRow.get(from.y)??[]).filter(x=>x>minX+1e-9&&x<maxX-1e-9)
      if(from.x>to.x)cuts.reverse()
      for(const x of cuts)result.push({x,y:from.y})
    }else if(from.x===to.x&&from.y!==to.y){
      const minY=Math.min(from.y,to.y),maxY=Math.max(from.y,to.y)
      const cuts=(byColumn.get(from.x)??[]).filter(y=>y>minY+1e-9&&y<maxY-1e-9)
      if(from.y>to.y)cuts.reverse()
      for(const y of cuts)result.push({x:from.x,y})
    }
  }
  return result
}
export function smoothBoundaryLoop(points:MapPoint[],anchors:Set<string>,spacing=SMOOTH_BOUNDARY_SPACING){
  if(points.length<4||spacing<=0)return points
  const loop=insertAnchorVertices(points,anchors),count=loop.length,anchorIndexes:number[]=[]
  loop.forEach((point,index)=>{if(anchors.has(pointKey(point)))anchorIndexes.push(index)})
  if(!anchorIndexes.length)return resampleClosedLoop(points,spacing)
  // Junction anchors split the outline into chains. Every chain is resampled from a
  // canonical end, so both territories sharing a border emit the exact same points
  // and their three-point curves overlap instead of leaving a gap.
  const start=anchorIndexes[0],rotated=loop.slice(start).concat(loop.slice(0,start))
  const isAnchor=rotated.map(point=>anchors.has(pointKey(point))),kept:MapPoint[]=[]
  let chainStart=0
  for(let index=1;index<=count;index++){
    const closes=index===count
    if(!closes&&!isAnchor[index])continue
    const chain=closes?[...rotated.slice(chainStart),rotated[0]]:rotated.slice(chainStart,index+1)
    const sampled=resampleSegment(chain,spacing)
    for(const point of sampled.slice(0,-1))kept.push(point)
    chainStart=index
  }
  return kept.length>=3?kept:points
}
function smoothClosedPath(ctx:CanvasRenderingContext2D,points:MapPoint[],fixed:boolean[]){
  if(points.length<3){polygon(ctx,points);return}
  const start=points.findIndex((_,index)=>fixed[index])
  if(start<0){
    ctx.beginPath()
    points.forEach((point,index)=>{
      const next=points[(index+1)%points.length],middle={x:(point.x+next.x)/2,y:(point.y+next.y)/2}
      if(index===0)ctx.moveTo(middle.x,middle.y)
      else ctx.quadraticCurveTo(point.x,point.y,middle.x,middle.y)
    })
    const first=points[0],second=points[1],middle={x:(first.x+second.x)/2,y:(first.y+second.y)/2}
    ctx.quadraticCurveTo(first.x,first.y,middle.x,middle.y);ctx.closePath()
    return
  }
  const count=points.length
  ctx.beginPath();ctx.moveTo(points[start].x,points[start].y)
  let index=start
  do{
    let next=index
    do{next=(next+1)%count}while(!fixed[next]&&next!==index)
    const chain:MapPoint[]=[]
    let cursor=(index+1)%count
    while(cursor!==next){chain.push(points[cursor]);cursor=(cursor+1)%count}
    const end=points[next]
    if(!chain.length)ctx.lineTo(end.x,end.y)
    else{
      const first=chain[0],last=chain[chain.length-1]
      ctx.lineTo((points[index].x+first.x)/2,(points[index].y+first.y)/2)
      for(let item=0;item<chain.length-1;item++){
        const current=chain[item],following=chain[item+1]
        ctx.quadraticCurveTo(current.x,current.y,(current.x+following.x)/2,(current.y+following.y)/2)
      }
      ctx.quadraticCurveTo(last.x,last.y,(last.x+end.x)/2,(last.y+end.y)/2)
      ctx.lineTo(end.x,end.y)
    }
    index=next
  }while(index!==start)
  ctx.closePath()
}
type BoundaryZoomStyle='exact'|'smooth'
export function boundaryRunLoops(runs:{y:number;x1:number;x2:number}[],cellSize:number,centered:boolean,style:BoundaryZoomStyle,anchors:BoundaryAnchors){
  return traceBoundaryLoops(runBoundaryEdges(runs,cellSize,centered)).map(loop=>style==='smooth'
    ?smoothBoundaryLoop(loop,anchors.points)
    :loop)
}
function cachedBoundaryRunLoops(runs:{y:number;x1:number;x2:number}[],cellSize:number,centered:boolean,style:BoundaryZoomStyle,anchors:BoundaryAnchors){
  let cache=runLoopCache.get(runs)
  if(!cache){cache=new Map();runLoopCache.set(runs,cache)}
  const cacheKey=`${cellSize}:${centered?1:0}:${style}:${anchors.signature}`
  const existing=cache.get(cacheKey)
  if(existing)return existing
  // At low zoom the outline is resampled in loose chords so staircase edges read as
  // curves; shared borders emit the same samples for both territories.
  const loops=boundaryRunLoops(runs,cellSize,centered,style,anchors)
  cache.set(cacheKey,loops)
  return loops
}
function cachedBoundaryFillPath(runs:{y:number;x1:number;x2:number}[],cellSize:number,centered:boolean){
  let cache=runFillPathCache.get(runs)
  if(!cache){cache=new Map();runFillPathCache.set(runs,cache)}
  const cacheKey=`${cellSize}:${centered?1:0}`
  const existing=cache.get(cacheKey)
  if(existing)return existing
  const offset=centered?cellSize/2:0,path=new Path2D()
  for(const run of runs)path.rect(run.x1-offset,run.y-offset,run.x2-run.x1+cellSize,cellSize)
  cache.set(cacheKey,path)
  return path
}

export function prepareTerritoryBoundaryGeometry(boundaries:TerritoryBoundary[]){
  const anchors=boundaryAnchors(boundaries)
  for(const boundary of boundaries){
    if(!boundary.cellSize)continue
    const runs=boundary.runs?.length?boundary.runs:boundary.cells?.length?cellsToRuns(boundary.cells,boundary.cellSize):null
    if(!runs?.length)continue
    const centered=boundary.cellAnchor==='center'
    cachedBoundaryFillPath(runs,boundary.cellSize,centered)
    for(const style of ['exact','smooth'] as const)
      cachedBoundaryRunLoops(runs,boundary.cellSize,centered,style,anchors)
  }
}

function drawTerritoryRuns(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,runs:{y:number;x1:number;x2:number}[],cellSize:number,color:string,selected:boolean,centered:boolean,anchors:BoundaryAnchors){
  const style:BoundaryZoomStyle=selected?'exact':boundaryZoomStyle(camera.zoom)
  if(style==='exact'){
    ctx.save();ctx.fillStyle=`${color}${selected?'46':'32'}`
    ctx.translate(w/2,h/2);ctx.scale(TILE_WIDTH*camera.zoom,-TILE_HEIGHT*camera.zoom);ctx.translate(-camera.x,-camera.y)
    ctx.fill(cachedBoundaryFillPath(runs,cellSize,centered));ctx.restore()
  }
  ctx.save();ctx.lineJoin=style==='exact'?'miter':'round';ctx.lineCap=style==='exact'?'square':'round'
  for(const loop of cachedBoundaryRunLoops(runs,cellSize,centered,style,anchors)){
    const screenPoints=loop.map(point=>project(point,camera,w,h))
    if(style==='exact')polygon(ctx,screenPoints);else smoothClosedPath(ctx,screenPoints,loop.map(point=>anchors.points.has(pointKey(point))))
    if(style!=='exact'){ctx.fillStyle=`${color}32`;ctx.fill()}
    if(!selected&&style!=='exact'){ctx.strokeStyle=color;ctx.globalAlpha=.32;ctx.lineWidth=5.5;ctx.shadowColor=color;ctx.shadowBlur=8;ctx.stroke();ctx.globalAlpha=1}
    ctx.strokeStyle=selected?'#ffd195':`${color}f2`;ctx.lineWidth=selected?2.8:style==='exact'?1.4:2.1;ctx.shadowColor=selected?'rgba(255,209,149,.42)':`${color}88`;ctx.shadowBlur=selected?4:style==='exact'?0:2;ctx.stroke()
  }
  ctx.restore()
}

function drawTerritoryCells(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,cells:MapPoint[],cellSize:number,color:string,selected:boolean,centered=false){
  if(!cells.length)return
  const keys=new Set(cells.map(cell=>`${cell.x},${cell.y}`))
  const offset=centered?cellSize/2:0
  ctx.save();ctx.fillStyle=`${color}${selected?'46':'32'}`;ctx.strokeStyle=selected?'#ffd195':`${color}e8`;ctx.lineWidth=selected?2.8:Math.max(1.5,Math.min(2.4,camera.zoom*10));ctx.lineJoin='round';ctx.lineCap='round';ctx.shadowColor=selected?'rgba(255,209,149,.42)':`${color}66`;ctx.shadowBlur=selected?4:2
  for(const cell of cells){
    const box=centered?centeredCellBounds(cell,cellSize):{minX:cell.x,maxX:cell.x+cellSize,minY:cell.y,maxY:cell.y+cellSize}
    const corners=[{x:box.minX,y:box.minY},{x:box.maxX,y:box.minY},{x:box.maxX,y:box.maxY},{x:box.minX,y:box.maxY}].map(point=>project(point,camera,w,h))
    polygon(ctx,corners);ctx.fill()
    const sides:[[MapPoint,MapPoint,string], [MapPoint,MapPoint,string], [MapPoint,MapPoint,string], [MapPoint,MapPoint,string]]=[
      [{x:cell.x-offset,y:cell.y-offset},{x:cell.x-offset,y:cell.y+cellSize-offset},`${cell.x-cellSize},${cell.y}`],
      [{x:cell.x+cellSize-offset,y:cell.y-offset},{x:cell.x+cellSize-offset,y:cell.y+cellSize-offset},`${cell.x+cellSize},${cell.y}`],
      [{x:cell.x-offset,y:cell.y-offset},{x:cell.x+cellSize-offset,y:cell.y-offset},`${cell.x},${cell.y-cellSize}`],
      [{x:cell.x-offset,y:cell.y+cellSize-offset},{x:cell.x+cellSize-offset,y:cell.y+cellSize-offset},`${cell.x},${cell.y+cellSize}`],
    ]
    for(const [a,b,neighbor] of sides)if(!keys.has(neighbor)){const pa=project(a,camera,w,h),pb=project(b,camera,w,h);ctx.beginPath();ctx.moveTo(pa.x,pa.y);ctx.lineTo(pb.x,pb.y);ctx.stroke()}
  }
  ctx.restore()
}
export function drawPlayerMarker(ctx:CanvasRenderingContext2D,x:number,y:number,color:string,scale:number,pawn:boolean){ctx.save();ctx.translate(x,y);ctx.shadowColor='rgba(0,0,0,.6)';ctx.shadowBlur=9;ctx.shadowOffsetY=4;ctx.fillStyle=color;ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=2;if(!pawn){const r=10*scale;ctx.beginPath();ctx.moveTo(0,r);ctx.bezierCurveTo(-r*.25,r*.35,-r,-r*.05,-r,-r*.72);ctx.bezierCurveTo(-r,-r*1.35,-r*.55,-r*1.78,0,-r*1.78);ctx.bezierCurveTo(r*.55,-r*1.78,r,-r*1.35,r,-r*.72);ctx.bezierCurveTo(r,-r*.05,r*.25,r*.35,0,r);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='rgba(8,15,24,.55)';ctx.beginPath();ctx.arc(0,-r*.75,r*.3,0,Math.PI*2);ctx.fill()}else{const r=16*scale;ctx.beginPath();ctx.arc(0,-r*.72,r*.3,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(-r*.28,-r*.34);ctx.bezierCurveTo(-r*.18,-r*.12,-r*.2,r*.08,-r*.48,r*.42);ctx.lineTo(r*.48,r*.42);ctx.bezierCurveTo(r*.2,r*.08,r*.18,-r*.12,r*.28,-r*.34);ctx.closePath();ctx.fill();ctx.stroke();ctx.beginPath();ctx.roundRect(-r*.62,r*.38,r*1.24,r*.28,r*.12);ctx.fill();ctx.stroke();ctx.beginPath();ctx.roundRect(-r*.78,r*.62,r*1.56,r*.3,r*.12);ctx.fill();ctx.stroke()}ctx.restore()}

export function renderBattleMap(ctx:CanvasRenderingContext2D,w:number,h:number,camera:Camera,towers:RenderTower[],options:RenderOptions={}){
  const territories=options.territories??TERRITORIES
  const exportTextScale=options.exportMode?(options.exportTextScale??2):1
  const offset = options.hive?.preview?.offset
  const visibleTowers = offset ? towers.map(t => ({ ...t, x: t.x + offset.x, y: t.y + offset.y })) : towers
  const chamber = options.hive?.chamberPreview ?? (options.hive && {
    x: options.hive.chamber.x + (offset?.x ?? 0),
    y: options.hive.chamber.y + (offset?.y ?? 0),
  })
  const gradient=ctx.createLinearGradient(0,0,0,h);gradient.addColorStop(0,'#2a2524');gradient.addColorStop(1,'#17191d');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
  polygon(ctx, SHIELD_ZONE_OUTLINE.map(point => project(point, camera, w, h)))
  ctx.fillStyle = 'rgba(164,173,182,.18)'
  ctx.strokeStyle = options.capitalOwner ? `${options.capitalOwner.color}b8` : 'rgba(195,204,213,.62)'
  ctx.lineWidth = 1.5
  ctx.fill()
  ctx.stroke()
  const corners=[unproject(0,0,camera,w,h),unproject(w,0,camera,w,h),unproject(w,h,camera,w,h),unproject(0,h,camera,w,h)]
  const minX=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x))-3)),maxX=Math.min(MAP_MAX,Math.ceil(Math.max(...corners.map(p=>p.x))+3)),minY=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.y))-3)),maxY=Math.min(MAP_MAX,Math.ceil(Math.max(...corners.map(p=>p.y))+3))
  if(!options.exportMode){
    const step=gridStepForZoom(camera.zoom)
    ctx.strokeStyle='rgba(170,185,204,.1)';ctx.lineWidth=camera.zoom>=.55?1.25:1
    const startX=Math.floor(minX/step)*step,startY=Math.floor(minY/step)*step
    for(let x=startX;x<=maxX;x+=step){const a=project({x:x-.5,y:minY-.5},camera,w,h),b=project({x:x-.5,y:maxY+.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
    for(let y=startY;y<=maxY;y+=step){const a=project({x:minX-.5,y:y-.5},camera,w,h),b=project({x:maxX+.5,y:y-.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
  }
  const boundaryAnchorsForMap=boundaryAnchors(options.territoryBoundaries??[])
  for(const boundary of options.territoryBoundaries??[])drawTerritoryBoundary(ctx,camera,w,h,boundary,boundary.territoryId===options.territoryEditor?.territoryId,boundaryAnchorsForMap,territories)
  if(options.territoryEditor?.active)drawTerritoryCells(ctx,camera,w,h,options.territoryEditor.cells,options.territoryEditor.cellSize,'#f1b968',true,true)
  const visibleTerritories=options.hive?[]:territories.filter(t=>t.x>=minX-7&&t.x<=maxX+7&&t.y>=minY-7&&t.y<=maxY+7)
  const visibleStructures=options.hive?[]:(options.structures??[]).filter(structure=>structure.x>=minX-20&&structure.x<=maxX+20&&structure.y>=minY-20&&structure.y<=maxY+20)
  if(camera.zoom>=MIN_SPRITE_ZOOM)for(const structure of visibleStructures){
    const tradeArea=centeredSquareFootprint({...structure,size:structure.tradeAreaSize}),blocked=centeredSquareFootprint(structure)
    ctx.save();ctx.setLineDash([5,4]);area(ctx,camera,w,h,tradeArea.minX,tradeArea.maxX,tradeArea.minY,tradeArea.maxY,'rgba(220,151,63,.045)','rgba(236,180,93,.28)');ctx.restore()
    area(ctx,camera,w,h,blocked.minX,blocked.maxX,blocked.minY,blocked.maxY,'rgba(220,151,63,.12)','rgba(255,203,119,.62)')
  }
  for(const territory of visibleTerritories){
    const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id)
    const width=territorySpriteWidth(territory,camera.zoom)
    if(camera.zoom>=MIN_SPRITE_ZOOM&&!drawBuildingSprite(ctx,p,territoryAssetKey(territory),width))territoryMarker(ctx,p,territory,camera.zoom,boundary?.owner?.color)
  }
  for(const structure of visibleStructures){
    if(camera.zoom<MIN_SPRITE_ZOOM)continue
    const p=project(structure,camera,w,h),width=structureSpriteWidth(camera.zoom)
    if(!drawBuildingSprite(ctx,p,structure.assetKey,width))marker(ctx,p.x,p.y,'tower','#d99b43',Math.max(.72,Math.min(1.35,camera.zoom*5)))
  }
  if (options.hive && chamber) {
    const { bounds, preview, editing } = options.hive
    ctx.save()
    ctx.setLineDash([6, 4])
    const box = preview?.bounds ?? bounds
    area(ctx, camera, w, h, box.minX, box.maxX, box.minY, box.maxY, 'rgba(231,177,95,.08)', 'rgba(252,193,108,.85)')
    ctx.restore()
    const reserved = chamberBounds(chamber)
    area(ctx, camera, w, h, reserved.minX, reserved.maxX, reserved.minY, reserved.maxY,
      options.hive.invalidChamber ? 'rgba(240,102,93,.24)' : 'rgba(134,218,104,.24)',
      options.hive.invalidChamber ? '#f48982' : '#a6eb8e')
    if (editing) drawHiveAreaHandles(ctx, camera, w, h, box)
  }
  if (!options.hive) {
    const { minX, maxX, minY, maxY } = CAPITAL_BLOCKED
    area(ctx,camera,w,h,minX,maxX,minY,maxY,'#b7404c99','#e87d86')
  }
  for (const tower of visibleTowers) {
    const selected = tower.id === options.selectedId
    const fill = options.defense ? tower.color + (selected ? 'a6' : '55') : tower.departed ? 'rgba(255,60,70,.38)' : selected ? 'rgba(87,180,255,.3)' : 'rgba(74,146,210,.18)'
    const stroke = selected && !tower.departed ? options.defense ? '#ffffff' : '#7dd3fc' : tower.color
    area(ctx, camera, w, h, tower.x-1, tower.x+1, tower.y-1, tower.y+1, fill, stroke)
  }
  const scale=Math.max(.72,Math.min(1.35,camera.zoom*5))
  const fixed=(options.exportMode?[...TURRETS,CAPITAL]:[...ARMORIES,...TURRETS,CAPITAL]).sort((a,b)=>b.y-a.y||a.x-b.x)
  for(const b of fixed){
    const footprint=b.type==='turret'?fixedBuildingFootprint(b):null,point=footprint?{x:(footprint.minX+footprint.maxX)/2,y:(footprint.minY+footprint.maxY)/2}:b,p=project(point,camera,w,h)
    if (footprint) {
      const { minX, maxX, minY, maxY } = footprint
      area(ctx, camera, w, h, minX, maxX, minY, maxY, '#651a26e6', '#a43a47')
      if (camera.zoom >= .12) {
        const halfWidth = TILE_WIDTH * camera.zoom
        const halfHeight = TILE_HEIGHT * camera.zoom
        ctx.beginPath()
        ctx.moveTo(p.x - halfWidth, p.y)
        ctx.lineTo(p.x + halfWidth, p.y)
        ctx.moveTo(p.x, p.y - halfHeight)
        ctx.lineTo(p.x, p.y + halfHeight)
        ctx.strokeStyle = '#b74b56'
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }
    const color=b.type==='capital'?'#d9a52e':b.type==='turret'?'#b76b2d':'#5e7f99'
    const width=options.defense ? Math.min(fixedSpriteWidth(b.type,camera.zoom), b.size * TILE_HEIGHT * camera.zoom) : fixedSpriteWidth(b.type,camera.zoom)
    const assetKey=b.type==='capital'?(options.fixedBuildingAssets?.capital??'capital'):b.type
    if(camera.zoom>=MIN_SPRITE_ZOOM&&!drawBuildingSprite(ctx,p,assetKey,width))marker(ctx,p.x,p.y,b.type,color,scale)
    if(b.type!=='turret'){
      const labelType=b.type
      if (options.defense && labelType === 'capital') {
        drawMapLabel(ctx, p.x, p.y + width * .25, 'Capital', options.capitalOwner?.tag ?? 'X:496 Y:494', color)
        continue
      }
      drawScaledLabel(ctx,{x:p.x,y:p.y+width*.34},exportTextScale,labelPoint=>
        drawFixedBuildingLabel(ctx,labelPoint,b.name,labelType,color,camera.zoom,Boolean(options.exportMode),labelType==='capital'?options.capitalOwner:undefined))
    }
  }
  const sortedTowers=[...visibleTowers].sort((a,b)=>b.y-a.y||a.x-b.x),showPlayerDetails=camera.zoom>=.12||Boolean(options.exportMode)
  const showHiveLabels = Boolean(options.hive && camera.zoom >= .38)
  const plotHeight = 3 * TILE_HEIGHT * camera.zoom
  for(const t of sortedTowers){
    const p=project(t,camera,w,h)
    if (options.defense) {
      const width = 3 * TILE_WIDTH * camera.zoom
      const height = 3 * TILE_HEIGHT * camera.zoom
      if (height >= 28) {
        drawHiveShelterLabel(ctx, p, t, camera.zoom, t.id === options.selectedId, height >= 39 ? t.totalPower : undefined, true)
      } else {
        ctx.save()
        ctx.textAlign = 'center'
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 11px system-ui'
        ctx.textBaseline = 'middle'
        if (height >= 18) {
          ctx.font = 'bold 10px system-ui'
          ctx.fillText(`X:${t.x} Y:${t.y}`, p.x, p.y, width - 3)
        } else {
          ctx.fillText(t.name, p.x, p.y, width - 3)
        }
        ctx.restore()
      }
      continue
    }
    const markerScale = options.hive ? Math.min(scale, camera.zoom * 5.5) : scale
    const markerColor = t.id === options.selectedId && !t.departed ? '#bceaff' : t.color
    if (options.hive?.showPower && t.totalPower != null) {
      if (!showHiveLabels) {
        drawHivePowerBadge(ctx, p, t.totalPower, camera.zoom)
        continue
      }
      const compactScale = Math.min(markerScale * .55, (plotHeight - 38) / 28)
      drawPlayerMarker(ctx, p.x, p.y + plotHeight / 2 - 3 - 11 * compactScale,
        markerColor, compactScale, true)
      continue
    }
    drawPlayerMarker(ctx,p.x,p.y + (showHiveLabels ? 14 : 0),markerColor,
      showHiveLabels ? markerScale * .55 : markerScale,showPlayerDetails)
  }
  if (options.hive?.invalidShelter) {
    const { x, y } = options.hive.invalidShelter
    area(ctx, camera, w, h, x-1, x+1, y-1, y+1, 'rgba(255,60,70,.38)', '#ff545d')
  }
  if (chamber) {
    const { x, y } = chamber
    const point = project({ x: x + 1.5, y: y + 1.5 }, camera, w, h)
    drawHiveChamber(ctx, point, Math.min(19, 53 * camera.zoom))
  }
  if(options.pointer&&camera.zoom>=.2){const p={x:clampCoordinate(options.pointer.x),y:clampCoordinate(options.pointer.y)},s=project(p,camera,w,h),rx=(TILE_WIDTH/2)*camera.zoom,ry=(TILE_HEIGHT/2)*camera.zoom;ctx.strokeStyle='#f5a55a';ctx.lineWidth=2;ctx.strokeRect(s.x-rx,s.y-ry,rx*2,ry*2);ctx.fillStyle='#f6c48e';ctx.font='12px Inter, system-ui';ctx.fillText(`X:${p.x} Y:${p.y}`,s.x+10,s.y-10)}
  ctx.fillStyle='rgba(7,10,15,.78)';ctx.fillRect(12,h-38,255,26);ctx.fillStyle='#c5cfdd';ctx.font='12px Inter, system-ui';ctx.fillText(`Center X:${Math.round(camera.x)} Y:${Math.round(camera.y)}  ·  ${Math.round(camera.zoom*100)}%`,22,h-21)
  if(options.defense && camera.zoom >= .12) for (const turret of TURRETS) {
    const p = project({ x: turret.x - .5, y: turret.y - .5 },camera,w,h)
    ctx.save()
    ctx.font = 'bold 12px system-ui'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fff'
    ctx.fillText('T' + turret.id.slice(-1),p.x,p.y + 4)
    ctx.restore()
  }
  if(!options.defense&&camera.zoom>=.045&&!options.exportMode)for(const turret of TURRETS){const footprint=fixedBuildingFootprint(turret),p=project({x:(footprint.minX+footprint.maxX)/2,y:(footprint.minY+footprint.maxY)/2},camera,w,h);drawNameLabel(ctx,p,turret.name,'#b76b2d',camera.zoom)}
  if(camera.zoom<MIN_SPRITE_ZOOM)for(const territory of visibleTerritories){const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id);drawScaledLabel(ctx,p,exportTextScale,labelPoint=>drawLowZoomTerritoryBadge(ctx,labelPoint,territory,boundary,camera.zoom))}
  else if(camera.zoom<.055)for(const territory of visibleTerritories){const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id);drawScaledLabel(ctx,p,exportTextScale,labelPoint=>drawCompactTerritoryBadge(ctx,labelPoint,territory,boundary,camera.zoom,Boolean(options.exportMode)))}
  else for(const territory of visibleTerritories){const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id),width=territorySpriteWidth(territory,camera.zoom);drawScaledLabel(ctx,{x:p.x,y:p.y+width*.28},exportTextScale,labelPoint=>drawTerritoryLabel(ctx,labelPoint,territory,boundary,camera.zoom,Boolean(options.exportMode),options.goldSandRates?.[territory.level]))}
  for(const structure of visibleStructures){
    const p=project(structure,camera,w,h),width=structureSpriteWidth(camera.zoom),badge=String(structure.level)
    const labelPoint={x:p.x,y:p.y+width*(camera.zoom<MIN_SPRITE_ZOOM?0:camera.zoom<.055?.25:.28)}
    drawScaledLabel(ctx,labelPoint,exportTextScale,localPoint=>{
      if(camera.zoom<MIN_SPRITE_ZOOM)drawLevelGemOnly(ctx,localPoint,badge,camera.zoom)
      else if(camera.zoom<.055)drawBandBadge(ctx,localPoint,badge,'Merchant Guild','#d99b43','#ffe2a2',camera.zoom)
      else drawPlaceLabel(ctx,localPoint,badge,'Merchant Guild',undefined,'#d99b43','#ffe2a2',camera.zoom)
    })
  }
  if (options.defense) return
  for (const t of sortedTowers) {
    if (options.hive ? !showHiveLabels && t.id !== options.selectedId : !showPlayerDetails) continue
    const p = project(t, camera, w, h)
    if (!options.hive) {
      drawHiveShelterLabel(ctx, p, t, camera.zoom, t.id === options.selectedId, undefined, true)
    } else if (showHiveLabels) {
      if (p.x < -100 || p.x > w + 100 || p.y < -70 || p.y > h + 70) continue
      drawScaledLabel(ctx,p,exportTextScale,localPoint=>
        drawHiveShelterLabel(ctx,localPoint,t,camera.zoom,t.id===options.selectedId,options.hive?.showPower?t.totalPower:undefined))
    } else {
      const labelPoint={x:p.x,y:p.y-(options.hive?43:31)}
      drawScaledLabel(ctx,labelPoint,exportTextScale,localPoint=>drawMapLabel(ctx,localPoint.x,localPoint.y,t.name,`X:${t.x}  Y:${t.y}`,t.color))
    }
  }
}

function drawHiveAreaHandles(ctx: CanvasRenderingContext2D, camera: Camera, width: number, height: number, bounds: Rect) {
  const x = [bounds.minX - .5, (bounds.minX + bounds.maxX) / 2, bounds.maxX + .5]
  const y = [bounds.minY - .5, (bounds.minY + bounds.maxY) / 2, bounds.maxY + .5]
  ctx.fillStyle = '#ffce88'
  ctx.strokeStyle = '#37261d'
  ctx.lineWidth = 1.5
  for (const [column, worldX] of x.entries()) {
    for (const [row, worldY] of y.entries()) {
      if (column === 1 && row === 1) continue
      const point = project({ x: worldX, y: worldY }, camera, width, height)
      ctx.fillRect(point.x - 4, point.y - 4, 8, 8)
      ctx.strokeRect(point.x - 4, point.y - 4, 8, 8)
    }
  }
}

function drawHivePowerBadge(ctx: CanvasRenderingContext2D, point: MapPoint, power: number, zoom: number) {
  const width = 3 * TILE_WIDTH * zoom
  const height = Math.min(15, 3 * TILE_HEIGHT * zoom)
  ctx.save()
  ctx.fillStyle = '#101922'
  ctx.fillRect(point.x - width / 2, point.y - height / 2, width, height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffd49a'
  ctx.font = `700 ${Math.min(11, height * .75)}px Inter, system-ui`
  ctx.fillText(formatPower(power), point.x, point.y, width * .9)
  ctx.restore()
}

function drawHiveShelterLabel(ctx: CanvasRenderingContext2D, point: MapPoint, tower: RenderTower, zoom: number, selected: boolean, power?: number, centered = false) {
  const width = 3 * TILE_WIDTH * zoom - 6
  const top = centered ? point.y - 17 : point.y - 1.5 * TILE_HEIGHT * zoom + 3
  const labelHeight = centered && power == null ? 24 : power == null ? 25 : 35
  ctx.save()
  ctx.fillStyle = tower.departed ? '#791f2b' : selected ? '#254a5f' : '#101922'
  ctx.beginPath()
  ctx.roundRect(point.x - width / 2, top, width, labelHeight, 3)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f2f7fb'
  ctx.font = '700 11px Inter, system-ui'
  if (centered) ctx.textBaseline = 'middle'
  ctx.fillText(tower.name, point.x, centered ? point.y - 10 : top + 10, width - 6)
  ctx.fillStyle = '#a9c4d6'
  ctx.font = '10px Inter, system-ui'
  ctx.fillText(`X:${tower.x} Y:${tower.y}`, point.x, centered ? point.y : top + 21, width - 6)
  if (power != null) {
    ctx.fillStyle = '#ffd49a'
    ctx.font = '700 10px Inter, system-ui'
    ctx.fillText(formatPower(power), point.x, centered ? point.y + 11 : top + 31, width - 6)
  }
  ctx.restore()
}

function drawHiveChamber(ctx: CanvasRenderingContext2D, point: MapPoint, radius: number) {
  ctx.save()
  ctx.translate(point.x, point.y)
  ctx.fillStyle = '#22392e'
  ctx.strokeStyle = '#9ddc83'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(-radius, -.85 * radius, radius * 2, radius * 1.7, radius * .3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#acf672'
  ctx.beginPath()
  ctx.ellipse(0, 0, radius * .48, radius * .62, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
