import type { MapTower, TerritoryBoundary } from '../../types'
import { formatPower } from '../../utils/format'
import { ARMORIES, CAPITAL, TERRITORIES, type Camera, type MapPoint, type Rect, type TerritoryPoint, clampCoordinate, fixedBuildingFootprint, gridStepForZoom, MAP_MAX, project, TILE_HEIGHT, TILE_WIDTH, TURRETS, unproject } from './mapGeometry'
import { chamberBounds, type HiveAreaChange } from './hiveLayout'
import { SHIELD_ZONE_OUTLINE } from './shieldZone'
import { centeredCellBounds } from './territoryBoundaries'
import { mapBuildingImage, territoryAssetKey, territoryDisplayName, type MapBuildingAssetKey } from './mapBuildingAssets'

type RenderTower = MapTower & { totalPower?: number }

interface RenderOptions {
  selectedId?: string | null
  pointer?: MapPoint | null
  exportMode?: boolean
  territoryBoundaries?: TerritoryBoundary[]
  territoryEditor?: { territoryId: string; cells: MapPoint[]; cellSize: number; active: boolean }
  hive?: { bounds: Rect; chamber: MapPoint; preview?: HiveAreaChange; chamberPreview?: MapPoint; invalidChamber?: boolean; editing?: boolean; showPower?: boolean }
}
const polygon=(ctx:CanvasRenderingContext2D,points:{x:number;y:number}[])=>{ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath()}
function area(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,minX:number,maxX:number,minY:number,maxY:number,fill:string,stroke:string){const points=[{x:minX-.5,y:minY-.5},{x:maxX+.5,y:minY-.5},{x:maxX+.5,y:maxY+.5},{x:minX-.5,y:maxY+.5}].map(p=>project(p,camera,w,h));polygon(ctx,points);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke()}
export function drawMapLabel(ctx:CanvasRenderingContext2D,x:number,y:number,title:string,subtitle:string,accent:string){ctx.save();ctx.font='700 13px Inter, system-ui, sans-serif';const width=Math.max(ctx.measureText(title).width,ctx.measureText(subtitle).width)+22;const left=x-width/2,top=y;ctx.fillStyle='rgba(8,12,18,.9)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(left,top,width,40,6);ctx.fill();ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#f3f6fb';ctx.fillText(title,x,top+16);ctx.font='11px Inter, system-ui, sans-serif';ctx.fillStyle='#9daabc';ctx.fillText(subtitle,x,top+31);ctx.restore()}
function singleLabel(ctx:CanvasRenderingContext2D,x:number,y:number,title:string,accent:string){ctx.save();ctx.font='700 12px Inter, system-ui, sans-serif';const width=ctx.measureText(title).width+18;ctx.fillStyle='rgba(8,12,18,.88)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(x-width/2,y-12,width,24,6);ctx.fill();ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#f3f6fb';ctx.fillText(title,x,y+4);ctx.restore()}
function marker(ctx:CanvasRenderingContext2D,x:number,y:number,type:'capital'|'turret'|'armory'|'tower',color:string,scale:number){ctx.save();ctx.translate(x,y);ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=10;ctx.shadowOffsetY=5;const r=(type==='capital'?28:type==='armory'?19:type==='turret'?16:18)*scale;ctx.fillStyle=color;ctx.strokeStyle=type==='capital'?'#ffe8a0':'rgba(255,255,255,.75)';ctx.lineWidth=2;if(type==='capital'){ctx.beginPath();for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;const px=Math.cos(a)*r,py=Math.sin(a)*r;i?ctx.lineTo(px,py):ctx.moveTo(px,py)}ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#161b22';ctx.fillRect(-r*.45,-r*.2,r*.9,r*.72);ctx.fillStyle='#ffd76d';ctx.fillRect(-r*.12,-r*.72,r*.24,r*.52)}else if(type==='armory'){ctx.beginPath();ctx.rect(-r*.72,-r*.55,r*1.44,r*1.1);ctx.fill();ctx.stroke();ctx.fillRect(-r*.42,-r*.92,r*.25,r*.38);ctx.fillRect(r*.17,-r*.92,r*.25,r*.38);ctx.fillStyle='rgba(8,15,24,.5)';ctx.fillRect(-r*.17,-r*.18,r*.34,r*.73)}else if(type==='turret'){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#18202a';ctx.fillRect(-r*.18,-r*.9,r*.36,r*1.8);ctx.fillRect(-r*.9,-r*.18,r*1.8,r*.36)}else{ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.82,r*.72);ctx.lineTo(-r*.82,r*.72);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='rgba(255,255,255,.8)';ctx.beginPath();ctx.arc(0,r*.05,r*.2,0,Math.PI*2);ctx.fill()}ctx.restore()}
function drawBuildingSprite(ctx:CanvasRenderingContext2D,point:MapPoint,key:MapBuildingAssetKey,width:number,tintColor?:string,neutral=false){
  const image=mapBuildingImage(key)
  if(!image)return false
  const height=width*(image.naturalHeight/image.naturalWidth),left=point.x-width/2,top=point.y-height*.66
  ctx.save();ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=Math.max(3,width*.08);ctx.shadowOffsetY=Math.max(2,width*.05)
  if(neutral)ctx.filter='grayscale(.72) saturate(.6)'
  ctx.drawImage(image,left,top,width,height)
  if(tintColor){ctx.globalCompositeOperation='source-atop';ctx.globalAlpha=.2;ctx.fillStyle=tintColor;ctx.fillRect(left,top,width,height)}
  ctx.restore();return true
}
function territoryMarker(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,zoom:number,ownerColor?:string){
  const color=ownerColor??'#929aa4',radius=Math.max(4,Math.min(10,zoom*80))
  ctx.save();ctx.translate(point.x,point.y);ctx.shadowColor='rgba(0,0,0,.65)';ctx.shadowBlur=5;ctx.shadowOffsetY=2
  ctx.fillStyle=color;ctx.strokeStyle='rgba(255,255,255,.82)';ctx.lineWidth=1.5;ctx.beginPath()
  if(territory.level===1)ctx.arc(0,0,radius,0,Math.PI*2)
  else{ctx.moveTo(0,-radius);ctx.lineTo(radius,0);ctx.lineTo(0,radius);ctx.lineTo(-radius,0);ctx.closePath()}
  ctx.fill();ctx.stroke();ctx.fillStyle='#10151e';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${Math.max(7,radius)}px Inter, system-ui`;ctx.fillText(String(territory.level),0,.5);ctx.restore()
}
function drawCompactTerritoryBadge(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,boundary:TerritoryBoundary|undefined,zoom:number){
  const scale=Math.max(.68,Math.min(1.2,zoom/.02)),badge=18*scale,height=18*scale
  const owner=boundary?.owner,prefix=owner?.tag?`[${owner.tag}] `:'',label=owner?`${prefix}${owner.name}`:territoryDisplayName(territory)
  const fontSize=Math.max(7,9*scale)
  ctx.save();ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`
  const labelWidth=Math.max(28,Math.min(112*scale,ctx.measureText(label).width+12*scale)),left=point.x-(badge+labelWidth)/2,top=point.y-height/2
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=3*scale;ctx.shadowOffsetY=1.5*scale
  ctx.fillStyle='#efa23d';ctx.strokeStyle='#ffe2a2';ctx.lineWidth=Math.max(1,1.2*scale);ctx.beginPath();ctx.moveTo(left+badge/2,top);ctx.lineTo(left+badge,top+3*scale);ctx.lineTo(left+badge-2*scale,top+height-3*scale);ctx.lineTo(left+badge/2,top+height+2*scale);ctx.lineTo(left+2*scale,top+height-3*scale);ctx.lineTo(left,top+3*scale);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.fillStyle='#fff8e8';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`900 ${Math.max(8,10*scale)}px Inter, system-ui`;ctx.fillText(String(territory.level),left+badge/2,top+height/2)
  const boxLeft=left+badge-1;ctx.fillStyle='rgba(45,32,20,.91)';ctx.strokeStyle=owner?.color??'#9c744c';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(boxLeft,top+1*scale,labelWidth,height-1*scale,3*scale);ctx.fill();ctx.stroke()
  ctx.fillStyle=owner?'#ff8b76':'#f4eee5';ctx.textAlign='left';ctx.font=`800 ${fontSize}px Inter, system-ui, sans-serif`;ctx.fillText(label,boxLeft+6*scale,top+height*.67,labelWidth-10*scale)
  ctx.restore()
}
function drawTerritoryLabel(ctx:CanvasRenderingContext2D,point:MapPoint,territory:TerritoryPoint,boundary:TerritoryBoundary|undefined,zoom:number){
  const city=territoryDisplayName(territory),owner=boundary?.owner
  const ownerPrefix=owner?.tag?`[${owner.tag}] `:'',accent=owner?.color??'#d7983f',detail=owner?`${ownerPrefix}${owner.name}`:city
  const compact=zoom<.13,scale=Math.max(.78,Math.min(1.4,zoom/.11)),primaryFont=(compact?10:11)*scale,secondaryFont=9*scale
  ctx.save();ctx.font=`800 ${primaryFont}px Inter, system-ui, sans-serif`
  const cityWidth=ctx.measureText(compact&&owner?`${ownerPrefix}${city}`:detail).width
  const subWidth=!compact&&owner?(ctx.font=`700 ${secondaryFont}px Inter, system-ui, sans-serif`,ctx.measureText(city).width):0
  const labelWidth=Math.max(42*scale,Math.min(190*scale,Math.max(cityWidth,subWidth)+18*scale)),height=(!compact&&owner?34:24)*scale
  const badge=height+2,left=point.x-(labelWidth+badge)/2,top=point.y+8
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=5;ctx.shadowOffsetY=2
  ctx.fillStyle='#f2a33c';ctx.strokeStyle='#ffe0a0';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(left+badge/2,top);ctx.lineTo(left+badge,top+5);ctx.lineTo(left+badge-3,top+height-4);ctx.lineTo(left+badge/2,top+height+2);ctx.lineTo(left+3,top+height-4);ctx.lineTo(left,top+5);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.fillStyle='#fff7e4';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`900 ${(compact?11:13)*scale}px Inter, system-ui`;ctx.fillText(String(territory.level),left+badge/2,top+height/2)
  const boxLeft=left+badge-2;ctx.fillStyle='rgba(42,31,20,.92)';ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(boxLeft,top+1,labelWidth,height,4);ctx.fill();ctx.stroke()
  ctx.textAlign='left';ctx.fillStyle=owner?'#ff765e':'#f5f0e8';ctx.font=`800 ${primaryFont}px Inter, system-ui, sans-serif`;ctx.fillText(compact&&owner?`${ownerPrefix}${city}`:detail,boxLeft+9*scale,top+(compact||!owner?16:14)*scale,labelWidth-14*scale)
  if(!compact&&owner){ctx.fillStyle='#d9dee7';ctx.font=`700 ${secondaryFont}px Inter, system-ui, sans-serif`;ctx.fillText(city,boxLeft+9*scale,top+28*scale,labelWidth-14*scale)}
  ctx.restore()
}
function territorySpriteWidth(territory:TerritoryPoint,zoom:number){
  const footprint=[0,7,8,9,10,11,13][territory.level]
  return Math.max(18,Math.min(180,footprint*TILE_WIDTH*zoom))
}
function fixedSpriteWidth(type:'capital'|'armory'|'turret',zoom:number){
  const footprint=type==='capital'?15:type==='armory'?9:3
  const maximum=type==='capital'?210:type==='armory'?145:62
  return Math.max(type==='turret'?18:26,Math.min(maximum,footprint*TILE_WIDTH*zoom))
}
function drawTerritoryBoundary(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,boundary:TerritoryBoundary,selected:boolean){
  const territory=TERRITORIES.find(item=>item.id===boundary.territoryId)
  if(!territory)return
  const color=boundary.owner?.color??'#9aa3ad'
  if(boundary.runs?.length&&boundary.cellSize){
    drawTerritoryRuns(ctx,camera,w,h,boundary.runs,boundary.cellSize,color,selected,boundary.cellAnchor==='center')
    return
  }
  if(boundary.cells?.length&&boundary.cellSize){
    drawTerritoryCells(ctx,camera,w,h,boundary.cells,boundary.cellSize,color,selected,boundary.cellAnchor==='center')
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
function pointLineDistance(point:MapPoint,a:MapPoint,b:MapPoint){
  const dx=b.x-a.x,dy=b.y-a.y
  if(!dx&&!dy)return Math.hypot(point.x-a.x,point.y-a.y)
  const amount=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy)))
  return Math.hypot(point.x-(a.x+amount*dx),point.y-(a.y+amount*dy))
}
export function simplifyBoundaryLoop(points:MapPoint[],tolerance:number){
  if(tolerance<=0||points.length<6)return points
  let result=[...points],changed=true,passes=0
  while(changed&&result.length>5&&passes++<10){
    changed=false
    let removed=0
    const next=result.filter((point,index,list)=>{
      const previous=list[(index-1+list.length)%list.length],following=list[(index+1)%list.length]
      if(removed<list.length-5&&pointLineDistance(point,previous,following)<=tolerance){changed=true;removed++;return false}
      return true
    })
    if(next.length<5)break
    result=next
  }
  return result
}
function smoothClosedPath(ctx:CanvasRenderingContext2D,points:MapPoint[]){
  ctx.beginPath()
  points.forEach((point,index)=>{
    const next=points[(index+1)%points.length],middle={x:(point.x+next.x)/2,y:(point.y+next.y)/2}
    if(index===0)ctx.moveTo(middle.x,middle.y)
    else ctx.quadraticCurveTo(point.x,point.y,middle.x,middle.y)
  })
  const first=points[0],second=points[1],middle={x:(first.x+second.x)/2,y:(first.y+second.y)/2}
  ctx.quadraticCurveTo(first.x,first.y,middle.x,middle.y);ctx.closePath()
}
type BoundaryZoomStyle='exact'|'smooth-near'|'smooth-mid'|'smooth-far'
function cachedBoundaryRunLoops(runs:{y:number;x1:number;x2:number}[],cellSize:number,centered:boolean,style:BoundaryZoomStyle){
  let cache=runLoopCache.get(runs)
  if(!cache){cache=new Map();runLoopCache.set(runs,cache)}
  const cacheKey=`${cellSize}:${centered?1:0}:${style}`
  const existing=cache.get(cacheKey)
  if(existing)return existing
  const byY=new Map<number,{x1:number;x2:number}[]>()
  for(const run of runs)byY.set(run.y,[...(byY.get(run.y)??[]),run])
  const offset=centered?cellSize/2:0,edges:BoundaryEdge[]=[]
  for(const run of runs){
    const left=run.x1-offset,right=run.x2+cellSize-offset,top=run.y-offset,bottom=run.y+cellSize-offset
    edges.push([{x:left,y:top},{x:left,y:bottom}],[{x:right,y:top},{x:right,y:bottom}])
    for(const segment of uncoveredRunSegments(run.x1,run.x2,byY.get(run.y-cellSize)??[],cellSize))edges.push([{x:segment.x1-offset,y:top},{x:segment.x2+cellSize-offset,y:top}])
    for(const segment of uncoveredRunSegments(run.x1,run.x2,byY.get(run.y+cellSize)??[],cellSize))edges.push([{x:segment.x1-offset,y:bottom},{x:segment.x2+cellSize-offset,y:bottom}])
  }
  const tolerance=style==='smooth-far'?3.5:style==='smooth-mid'?2.2:style==='smooth-near'?1.2:0
  const loops=traceBoundaryLoops(edges).map(loop=>simplifyBoundaryLoop(loop,tolerance))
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
  for(const boundary of boundaries){
    if(!boundary.runs?.length||!boundary.cellSize)continue
    const centered=boundary.cellAnchor==='center'
    cachedBoundaryFillPath(boundary.runs,boundary.cellSize,centered)
    for(const style of ['exact','smooth-near','smooth-mid','smooth-far'] as const)
      cachedBoundaryRunLoops(boundary.runs,boundary.cellSize,centered,style)
  }
}

function drawTerritoryRuns(ctx:CanvasRenderingContext2D,camera:Camera,w:number,h:number,runs:{y:number;x1:number;x2:number}[],cellSize:number,color:string,selected:boolean,centered=false){
  const style:BoundaryZoomStyle=selected||camera.zoom>.1?'exact':camera.zoom<=.025?'smooth-far':camera.zoom<=.055?'smooth-mid':'smooth-near'
  if(style==='exact'){
    ctx.save();ctx.fillStyle=`${color}${selected?'46':'32'}`
    ctx.translate(w/2,h/2);ctx.scale(TILE_WIDTH*camera.zoom,-TILE_HEIGHT*camera.zoom);ctx.translate(-camera.x,-camera.y)
    ctx.fill(cachedBoundaryFillPath(runs,cellSize,centered));ctx.restore()
  }
  ctx.save();ctx.lineJoin=style==='exact'?'miter':'round';ctx.lineCap=style==='exact'?'square':'round'
  for(const loop of cachedBoundaryRunLoops(runs,cellSize,centered,style)){
    const screenPoints=loop.map(point=>project(point,camera,w,h))
    if(style==='exact')polygon(ctx,screenPoints);else smoothClosedPath(ctx,screenPoints)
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
  const offset = options.hive?.preview?.offset
  const visibleTowers = offset ? towers.map(t => ({ ...t, x: t.x + offset.x, y: t.y + offset.y })) : towers
  const chamber = options.hive?.chamberPreview ?? (options.hive && {
    x: options.hive.chamber.x + (offset?.x ?? 0),
    y: options.hive.chamber.y + (offset?.y ?? 0),
  })
  const gradient=ctx.createLinearGradient(0,0,0,h);gradient.addColorStop(0,'#2a2524');gradient.addColorStop(1,'#17191d');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
  polygon(ctx, SHIELD_ZONE_OUTLINE.map(point => project(point, camera, w, h)))
  ctx.fillStyle = 'rgba(164,173,182,.18)'
  ctx.strokeStyle = 'rgba(195,204,213,.62)'
  ctx.lineWidth = 1.5
  ctx.fill()
  ctx.stroke()
  const corners=[unproject(0,0,camera,w,h),unproject(w,0,camera,w,h),unproject(w,h,camera,w,h),unproject(0,h,camera,w,h)]
  const minX=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x))-3)),maxX=Math.min(MAP_MAX,Math.ceil(Math.max(...corners.map(p=>p.x))+3)),minY=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.y))-3)),maxY=Math.min(MAP_MAX,Math.ceil(Math.max(...corners.map(p=>p.y))+3))
  const step=gridStepForZoom(camera.zoom)
  ctx.strokeStyle='rgba(170,185,204,.1)';ctx.lineWidth=camera.zoom>=.55?1.25:1
  const startX=Math.floor(minX/step)*step,startY=Math.floor(minY/step)*step
  for(let x=startX;x<=maxX;x+=step){const a=project({x:x-.5,y:minY-.5},camera,w,h),b=project({x:x-.5,y:maxY+.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
  for(let y=startY;y<=maxY;y+=step){const a=project({x:minX-.5,y:y-.5},camera,w,h),b=project({x:maxX+.5,y:y-.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
  for(const boundary of options.territoryBoundaries??[])drawTerritoryBoundary(ctx,camera,w,h,boundary,boundary.territoryId===options.territoryEditor?.territoryId)
  if(options.territoryEditor?.active)drawTerritoryCells(ctx,camera,w,h,options.territoryEditor.cells,options.territoryEditor.cellSize,'#f1b968',true,true)
  const visibleTerritories=options.hive?[]:TERRITORIES.filter(t=>t.x>=minX-7&&t.x<=maxX+7&&t.y>=minY-7&&t.y<=maxY+7)
  for(const territory of visibleTerritories){
    const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id)
    const width=territorySpriteWidth(territory,camera.zoom)
    if(camera.zoom>=.028&&!drawBuildingSprite(ctx,p,territoryAssetKey(territory),width,boundary?.owner?.color,!boundary?.owner))territoryMarker(ctx,p,territory,camera.zoom,boundary?.owner?.color)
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
  for(const t of visibleTowers){area(ctx,camera,w,h,t.x-1,t.x+1,t.y-1,t.y+1,t.id===options.selectedId?'rgba(87,180,255,.3)':'rgba(74,146,210,.18)',t.id===options.selectedId?'#7dd3fc':t.color)}
  const scale=Math.max(.72,Math.min(1.35,camera.zoom*5))
  const fixed=[...ARMORIES,...TURRETS,CAPITAL].sort((a,b)=>b.y-a.y||a.x-b.x)
  for(const b of fixed){
    const footprint=b.type==='turret'?fixedBuildingFootprint(b):null,point=footprint?{x:(footprint.minX+footprint.maxX)/2,y:(footprint.minY+footprint.maxY)/2}:b,p=project(point,camera,w,h)
    const color=b.type==='capital'?'#d9a52e':b.type==='turret'?'#b76b2d':'#5e7f99',width=fixedSpriteWidth(b.type,camera.zoom)
    if(!drawBuildingSprite(ctx,p,b.type,width))marker(ctx,p.x,p.y,b.type,color,scale)
    if(b.type!=='turret'&&(camera.zoom>=.045||options.exportMode))drawMapLabel(ctx,p.x,p.y+width*.3,b.name,`X:${b.x}  Y:${b.y}`,color)
  }
  const sortedTowers=[...visibleTowers].sort((a,b)=>b.y-a.y||a.x-b.x),showPlayerDetails=camera.zoom>=.12||Boolean(options.exportMode)
  const showHiveLabels = Boolean(options.hive && camera.zoom >= .38)
  const plotHeight = 3 * TILE_HEIGHT * camera.zoom
  for(const t of sortedTowers){
    const p=project(t,camera,w,h)
    const markerScale = options.hive ? Math.min(scale, camera.zoom * 5.5) : scale
    if (options.hive?.showPower && t.totalPower != null) {
      if (!showHiveLabels) {
        drawHivePowerBadge(ctx, p, t.totalPower, camera.zoom)
        continue
      }
      const compactScale = Math.min(markerScale * .55, (plotHeight - 38) / 28)
      drawPlayerMarker(ctx, p.x, p.y + plotHeight / 2 - 3 - 11 * compactScale,
        t.id === options.selectedId ? '#bceaff' : t.color, compactScale, true)
      continue
    }
    drawPlayerMarker(ctx,p.x,p.y + (showHiveLabels ? 14 : 0),t.id===options.selectedId?'#bceaff':t.color,
      showHiveLabels ? markerScale * .55 : markerScale,showPlayerDetails)
  }
  if (chamber) {
    const { x, y } = chamber
    const point = project({ x: x + 1.5, y: y + 1.5 }, camera, w, h)
    drawHiveChamber(ctx, point, Math.min(19, 53 * camera.zoom))
  }
  if(options.pointer&&camera.zoom>=.2){const p={x:clampCoordinate(options.pointer.x),y:clampCoordinate(options.pointer.y)},s=project(p,camera,w,h),rx=(TILE_WIDTH/2)*camera.zoom,ry=(TILE_HEIGHT/2)*camera.zoom;ctx.strokeStyle='#f5a55a';ctx.lineWidth=2;ctx.strokeRect(s.x-rx,s.y-ry,rx*2,ry*2);ctx.fillStyle='#f6c48e';ctx.font='12px Inter, system-ui';ctx.fillText(`X:${p.x} Y:${p.y}`,s.x+10,s.y-10)}
  ctx.fillStyle='rgba(7,10,15,.78)';ctx.fillRect(12,h-38,255,26);ctx.fillStyle='#c5cfdd';ctx.font='12px Inter, system-ui';ctx.fillText(`Center X:${Math.round(camera.x)} Y:${Math.round(camera.y)}  ·  ${Math.round(camera.zoom*100)}%`,22,h-21)
  if(camera.zoom>=.045||options.exportMode)for(const turret of TURRETS){const footprint=fixedBuildingFootprint(turret),p=project({x:(footprint.minX+footprint.maxX)/2,y:(footprint.minY+footprint.maxY)/2},camera,w,h);singleLabel(ctx,p.x,p.y,turret.name,'#b76b2d')}
  if(camera.zoom<.055)for(const territory of visibleTerritories){const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id);drawCompactTerritoryBadge(ctx,p,territory,boundary,camera.zoom)}
  else for(const territory of visibleTerritories){const p=project(territory,camera,w,h),boundary=options.territoryBoundaries?.find(item=>item.territoryId===territory.id),width=territorySpriteWidth(territory,camera.zoom);drawTerritoryLabel(ctx,{x:p.x,y:p.y+width*.28},territory,boundary,camera.zoom)}
  for (const t of sortedTowers) {
    if (options.hive ? !showHiveLabels && t.id !== options.selectedId : !showPlayerDetails) continue
    const p = project(t, camera, w, h)
    if (showHiveLabels) {
      if (p.x < -100 || p.x > w + 100 || p.y < -70 || p.y > h + 70) continue
      drawHiveShelterLabel(ctx, p, t, camera.zoom, t.id === options.selectedId, options.hive?.showPower ? t.totalPower : undefined)
    } else {
      drawMapLabel(ctx, p.x, p.y - (options.hive ? 43 : 31), t.name, `X:${t.x}  Y:${t.y}`, t.color)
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

function drawHiveShelterLabel(ctx: CanvasRenderingContext2D, point: MapPoint, tower: MapTower, zoom: number, selected: boolean, power?: number) {
  const width = 3 * TILE_WIDTH * zoom - 6
  const top = point.y - 1.5 * TILE_HEIGHT * zoom + 3
  ctx.save()
  ctx.fillStyle = selected ? '#254a5f' : '#101922'
  ctx.beginPath()
  ctx.roundRect(point.x - width / 2, top, width, power == null ? 25 : 35, 3)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f2f7fb'
  ctx.font = '700 11px Inter, system-ui'
  ctx.fillText(tower.name, point.x, top + 10, width - 6)
  ctx.fillStyle = '#a9c4d6'
  ctx.font = '10px Inter, system-ui'
  ctx.fillText(`X:${tower.x} Y:${tower.y}`, point.x, top + 21, width - 6)
  if (power != null) {
    ctx.fillStyle = '#ffd49a'
    ctx.font = '700 10px Inter, system-ui'
    ctx.fillText(formatPower(power), point.x, top + 31, width - 6)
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
