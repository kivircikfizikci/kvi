import type { BlackGoldParticipant } from '../../types'
import { BGB_GRID_SIZE, BGB_OBJECTIVE_SIZE, BGB_PARTICIPANT_SIZE, BGB_TILE_SIZE, BLACK_GOLD_LANDING_SLOTS, BLACK_GOLD_LANDING_ZONES, BLACK_GOLD_OBJECTIVES, landingSlots, toGamePoint, type BlackGoldBaseSide, type BlackGoldCamera, type BlackGoldObjective, type BlackGoldObjectiveType, type BlackGoldPoint, type BlackGoldRect, footprint, projectBlackGold, unprojectBlackGold } from './blackGoldGeometry'
import { placeBlackGoldLabel } from './blackGoldLabels'
import { drawPlayerMarker } from './mapRenderer'

interface BlackGoldRenderOptions {
  selectedId?: string | null;
  pointer?: { x: number; y: number } | null;
  exportMode?: boolean;
  teamColor: string;
  teamName: string;
  ownBase?: BlackGoldBaseSide;
  routes?: { from: {x:number;y:number}; to: {x:number;y:number}; color: string; highlighted: boolean }[];
  objectiveGroups?: Record<string, string>;
  objectiveScale?: number;
  objectiveTitleScale?: number;
  objectiveGroupScale?: number;
  hideGrid?: boolean;
  hideFieldTint?: boolean;
  hideLandingZones?: boolean;
  hideCoordinates?: boolean;
  hideStatus?: boolean;
}
const objectiveColors: Record<BlackGoldObjectiveType, string> = {
  'rare-earth': '#f6c84a',
  'field-hospital': '#45c58c',
  'military-base': '#ef7b45',
  'oil-refinery': '#d49a42',
  base: '#5c8fd9',
}

interface MapLabel {
  anchor: BlackGoldPoint;
  title: string;
  subtitle?: string;
  color: string;
  selected?: boolean;
  titleScale?: number;
  subtitleScale?: number;
  belowOffset?: number;
}

function drawBlackGoldLabels(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  labels: MapLabel[], blocked: BlackGoldRect[],
) {
  ctx.save();
  const fitted = labels.flatMap(label => {
    const { anchor, subtitle, selected, titleScale = 1, subtitleScale = 1, belowOffset } = label;
    if (anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height) return [];
    const limit = Math.max(30, Math.min(width - 24, selected ? 200 : Math.max(102, 102 * Math.max(titleScale, subtitleScale))));
    let title = label.title;
    const titleSize = 11 * titleScale;
    ctx.font = `700 ${titleSize}px Inter, system-ui, sans-serif`;
    if (ctx.measureText(title).width > limit) {
      const chars = Array.from(title);
      do { chars.pop(); title = chars.join('') + '…'; }
      while (chars.length && ctx.measureText(title).width > limit);
    }
    const titleWidth = ctx.measureText(title).width;
    const subtitleSize = 10 * subtitleScale;
    ctx.font = `${subtitleSize}px Inter, system-ui, sans-serif`;
    const boxWidth = Math.max(titleWidth, subtitle ? ctx.measureText(subtitle).width : 0) + 14;
    const boxHeight = subtitle ? 12 + titleSize + subtitleSize : 8 + titleSize;
    const forcedLeft = Math.max(5, Math.min(width - boxWidth - 5, anchor.x - boxWidth / 2));
    const forcedTop = belowOffset === undefined ? undefined : Math.max(5, Math.min(height - boxHeight - 5, anchor.y + belowOffset));
    const rect = forcedTop === undefined
      ? placeBlackGoldLabel(anchor, boxWidth, boxHeight, { width, height }, blocked, selected || Math.max(titleScale, subtitleScale) > 1)
      : { minX: forcedLeft, minY: forcedTop, maxX: forcedLeft + boxWidth, maxY: forcedTop + boxHeight };
    if (!rect) return [];
    blocked.push(rect);
    return [{ ...label, title, rect }];
  });

  for (const { anchor, rect, color, selected } of fitted) {
    const x = Math.max(rect.minX, Math.min(rect.maxX, anchor.x));
    const y = Math.max(rect.minY, Math.min(rect.maxY, anchor.y));
    const distance = Math.hypot(x - anchor.x, y - anchor.y);
    if (!distance) continue;
    const start = Math.min(16 / distance, 1);
    ctx.globalAlpha = selected ? .95 : .55;
    ctx.strokeStyle = color;
    ctx.lineWidth = selected ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(anchor.x + (x - anchor.x) * start, anchor.y + (y - anchor.y) * start);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { title, subtitle, color, selected, rect, titleScale = 1, subtitleScale = 1 } of fitted) {
    const center = (rect.minX + rect.maxX) / 2;
    ctx.fillStyle = 'rgba(8,12,18,.94)';
    ctx.strokeStyle = selected ? '#fff4d9' : color;
    ctx.lineWidth = selected ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(rect.minX, rect.minY, rect.maxX - rect.minX, rect.maxY - rect.minY, 5);
    ctx.fill();
    ctx.stroke();
    const titleSize = 11 * titleScale;
    ctx.font = `700 ${titleSize}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#f3f6fb';
    ctx.fillText(title, center, rect.minY + 4 + titleSize / 2);
    if (subtitle) {
      const subtitleSize = 10 * subtitleScale;
      ctx.font = `800 ${subtitleSize}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = '#a8b5c6';
      ctx.fillText(subtitle, center, rect.minY + 8 + titleSize + subtitleSize / 2);
    }
  }
  ctx.restore();
}

function drawFootprint(ctx:CanvasRenderingContext2D,camera:BlackGoldCamera,w:number,h:number,x:number,y:number,size:number,fill:string,stroke:string){
  const rect=footprint(x,y,size),a=projectBlackGold({x:rect.minX-.5,y:rect.minY-.5},camera,w,h),b=projectBlackGold({x:rect.maxX+.5,y:rect.maxY+.5},camera,w,h)
  ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y)
}

function objectiveIcon(ctx:CanvasRenderingContext2D,objective:BlackGoldObjective,color:string,x:number,y:number,scale:number){
  const r=15*scale
  ctx.save();ctx.translate(x,y);ctx.shadowColor='rgba(0,0,0,.65)';ctx.shadowBlur=10;ctx.shadowOffsetY=4;ctx.fillStyle=color;ctx.strokeStyle='rgba(255,244,208,.82)';ctx.lineWidth=2
  if(objective.type==='rare-earth'){
    ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.86,-r*.16);ctx.lineTo(r*.6,r*.86);ctx.lineTo(-r*.6,r*.86);ctx.lineTo(-r*.86,-r*.16);ctx.closePath();ctx.fill();ctx.stroke()
    ctx.strokeStyle='#5c3f0d';ctx.beginPath();ctx.moveTo(0,-r*.55);ctx.lineTo(r*.48,0);ctx.lineTo(0,r*.55);ctx.lineTo(-r*.48,0);ctx.closePath();ctx.stroke()
  }
  else if(objective.type==='field-hospital'){ctx.beginPath();ctx.roundRect(-r,-r*.78,r*2,r*1.56,4);ctx.fill();ctx.stroke();ctx.fillStyle='#edf8ed';ctx.fillRect(-r*.2,-r*.62,r*.4,r*1.24);ctx.fillRect(-r*.62,-r*.2,r*1.24,r*.4)}
  else if(objective.type==='military-base'){ctx.beginPath();ctx.moveTo(-r,r*.8);ctx.lineTo(-r,-r*.55);ctx.lineTo(-r*.5,-r);ctx.lineTo(0,-r*.55);ctx.lineTo(r*.5,-r);ctx.lineTo(r,-r*.55);ctx.lineTo(r,r*.8);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#2a211e';ctx.fillRect(-r*.18,r*.05,r*.36,r*.75)}
  else if(objective.type==='oil-refinery'){
    ctx.beginPath();ctx.moveTo(-r,r*.78);ctx.lineTo(-r,-r*.08);ctx.lineTo(-r*.58,-r*.38);ctx.lineTo(-r*.58,-r*.08);ctx.lineTo(-r*.12,-r*.38);ctx.lineTo(-r*.12,-r*.08);ctx.lineTo(r*.34,-r*.38);ctx.lineTo(r*.34,-r*.08);ctx.lineTo(r,r*.18);ctx.lineTo(r,r*.78);ctx.closePath();ctx.fill();ctx.stroke()
    ctx.fillRect(-r*.82,-r*.88,r*.2,r*.8);ctx.strokeRect(-r*.82,-r*.88,r*.2,r*.8)
    ctx.fillRect(-r*.36,-r*1.12,r*.2,r*1.04);ctx.strokeRect(-r*.36,-r*1.12,r*.2,r*1.04)
    ctx.fillRect(r*.1,-r*.76,r*.2,r*.68);ctx.strokeRect(r*.1,-r*.76,r*.2,r*.68)
    ctx.fillStyle='#2d2118';for(const wx of[-.72,-.28,.18,.64])ctx.fillRect(r*wx,r*.32,r*.2,r*.24)
    ctx.fillStyle=color;ctx.globalAlpha=.7;for(const [sx,sy,sr] of [[-.25,-1.3,.16],[-.08,-1.5,.2],[.14,-1.68,.24]] as const){ctx.beginPath();ctx.arc(r*sx,r*sy,r*sr,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1
  }
  else{ctx.beginPath();ctx.moveTo(-r,r);ctx.lineTo(-r,-r*.35);ctx.lineTo(0,-r);ctx.lineTo(r,-r*.35);ctx.lineTo(r,r);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#18202a';ctx.fillRect(-r*.18,r*.2,r*.36,r*.8)}
  ctx.restore()
}

function drawLandingZone(ctx:CanvasRenderingContext2D,camera:BlackGoldCamera,w:number,h:number,side:BlackGoldBaseSide,own:boolean,teamColor:string,showLabels:boolean){
  const zone=BLACK_GOLD_LANDING_ZONES[side]
  const a=projectBlackGold({x:zone.minX-.5,y:zone.minY-.5},camera,w,h),b=projectBlackGold({x:zone.maxX+.5,y:zone.maxY+.5},camera,w,h)
  const width=b.x-a.x,height=b.y-a.y
  ctx.save()
  ctx.fillStyle=own?`${teamColor}14`:'rgba(212,87,87,.10)'
  ctx.fillRect(a.x,a.y,width,height)
  ctx.strokeStyle=own?`${teamColor}aa`:'rgba(212,87,87,.55)'
  ctx.lineWidth=own?2:1.4
  if(!own)ctx.setLineDash([7,6])
  ctx.strokeRect(a.x,a.y,width,height)
  ctx.setLineDash([])
  for(const slot of landingSlots(side)){
    const p=projectBlackGold({x:slot.x-1.5,y:slot.y-1.5},camera,w,h),q=projectBlackGold({x:slot.x+1.5,y:slot.y+1.5},camera,w,h)
    ctx.fillStyle=own?`${teamColor}1f`:'rgba(255,255,255,.05)'
    ctx.strokeStyle=own?'rgba(255,255,255,.20)':'rgba(255,255,255,.11)'
    ctx.lineWidth=1
    ctx.fillRect(p.x,p.y,q.x-p.x,q.y-p.y)
    ctx.strokeRect(p.x,p.y,q.x-p.x,q.y-p.y)
  }
  if(showLabels){
    const label=own?`OUR LANDING · ${BLACK_GOLD_LANDING_SLOTS} PLOTS`:'ENEMY LANDING'
    const p=projectBlackGold({x:(zone.minX+zone.maxX)/2,y:zone.minY-1.5},camera,w,h)
    ctx.font='700 10px Inter, system-ui, sans-serif'
    const labelWidth=ctx.measureText(label).width+12
    ctx.fillStyle='rgba(8,12,18,.88)'
    ctx.strokeStyle=own?teamColor:'#d45757'
    ctx.lineWidth=1
    ctx.beginPath()
    ctx.roundRect(p.x-labelWidth/2,p.y-9,labelWidth,18,5)
    ctx.fill();ctx.stroke()
    ctx.fillStyle=own?teamColor:'#e4a0a0'
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillText(label,p.x,p.y)
  }
  ctx.restore()
}

export function renderBlackGoldMap(ctx:CanvasRenderingContext2D,w:number,h:number,camera:BlackGoldCamera,participants:BlackGoldParticipant[],options:BlackGoldRenderOptions){
  const ownBase=options.ownBase??'south-west'
  const sand=ctx.createLinearGradient(0,0,w,h);sand.addColorStop(0,'#4a3b27');sand.addColorStop(.48,'#2f2b21');sand.addColorStop(1,'#211e19');ctx.fillStyle=sand;ctx.fillRect(0,0,w,h)
  const topLeft=projectBlackGold({x:-.5,y:-.5},camera,w,h),bottomRight=projectBlackGold({x:BGB_GRID_SIZE-.5,y:BGB_GRID_SIZE-.5},camera,w,h)
  if(!options.hideFieldTint){ctx.fillStyle='rgba(174,133,74,.13)';ctx.fillRect(topLeft.x,topLeft.y,bottomRight.x-topLeft.x,bottomRight.y-topLeft.y)}
  ctx.save();ctx.beginPath();ctx.rect(topLeft.x,topLeft.y,bottomRight.x-topLeft.x,bottomRight.y-topLeft.y);ctx.clip()
  const scale=Math.max(.72,Math.min(1.35,camera.zoom*3.8))
  const showLabels=camera.zoom>=.13||Boolean(options.exportMode)
  const showCoordinates=!options.hideCoordinates&&(camera.zoom>=.38||Boolean(options.exportMode))
  if(!options.hideLandingZones){
    drawLandingZone(ctx,camera,w,h,ownBase,true,options.teamColor,showLabels)
    drawLandingZone(ctx,camera,w,h,ownBase==='south-west'?'north-east':'south-west',false,options.teamColor,showLabels)
  }
  const corners=[unprojectBlackGold(0,0,camera,w,h),unprojectBlackGold(w,h,camera,w,h)],minX=Math.max(0,Math.floor(Math.min(corners[0].x,corners[1].x))),maxX=Math.min(BGB_GRID_SIZE,Math.ceil(Math.max(corners[0].x,corners[1].x))),minY=Math.max(0,Math.floor(Math.min(corners[0].y,corners[1].y))),maxY=Math.min(BGB_GRID_SIZE,Math.ceil(Math.max(corners[0].y,corners[1].y)))
  if(!options.hideGrid){const step=camera.zoom>=.45?1:camera.zoom>=.2?5:10;ctx.strokeStyle='rgba(236,218,177,.09)';ctx.lineWidth=1
    for(let x=Math.floor(minX/step)*step;x<=maxX;x+=step){const a=projectBlackGold({x:x-.5,y:minY-.5},camera,w,h),b=projectBlackGold({x:x-.5,y:maxY-.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
    for(let y=Math.floor(minY/step)*step;y<=maxY;y+=step){const a=projectBlackGold({x:minX-.5,y:y-.5},camera,w,h),b=projectBlackGold({x:maxX-.5,y:y-.5},camera,w,h);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}}
  ctx.restore()
  const blocked: BlackGoldRect[] = [{ minX: 12, maxX: 297, minY: h - 38, maxY: h - 12 }];
  const objectiveLabels: MapLabel[] = [];
  for(const objective of BLACK_GOLD_OBJECTIVES){
    const baseSide:BlackGoldBaseSide|undefined=objective.type==='base'?(objective.id==='base-south-west'?'south-west':'north-east'):undefined
    const own=baseSide!==undefined&&baseSide===ownBase
    const color=baseSide?(own?options.teamColor:'#d45757'):objectiveColors[objective.type]
    drawFootprint(ctx,camera,w,h,objective.x,objective.y,BGB_OBJECTIVE_SIZE,`${color}20`,`${color}88`)
    const p=projectBlackGold(objective,camera,w,h)
    const objectiveScale=scale*(options.objectiveScale??1)
    objectiveIcon(ctx,objective,color,p.x,p.y,objectiveScale)
    blocked.push(footprint(p.x,p.y,36*objectiveScale))
    if(showLabels)objectiveLabels.push({
      anchor:p,
      title:baseSide?(own?'Our Base':'Enemy Base'):objective.name,
      color,
      subtitle:options.objectiveGroups?.[objective.id] ?? (showCoordinates?`X:${toGamePoint(objective).x}  Y:${toGamePoint(objective).y}`:undefined),
      titleScale:options.objectiveTitleScale,
      subtitleScale:options.objectiveGroups?.[objective.id] ? options.objectiveGroupScale : undefined,
      belowOffset:options.objectiveGroups?.[objective.id] ? 18*objectiveScale : undefined,
    })
  }
  const placed=participants.filter(participant=>participant.x!==undefined&&participant.y!==undefined)
  for (const route of options.routes ?? []) {
    const from = projectBlackGold(route.from, camera, w, h);
    const to = projectBlackGold(route.to, camera, w, h);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.save();
    ctx.strokeStyle = route.color;
    ctx.fillStyle = route.color;
    const head = route.highlighted ? 16 : 13;
    ctx.globalAlpha = route.highlighted ? 1 : .82;
    ctx.lineWidth = route.highlighted ? 5 : 3.2;
    ctx.lineCap = 'round';
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - head * Math.cos(angle - .53), to.y - head * Math.sin(angle - .53));
    ctx.lineTo(to.x - head * Math.cos(angle + .53), to.y - head * Math.sin(angle + .53));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for(const participant of placed){drawFootprint(ctx,camera,w,h,participant.x!,participant.y!,BGB_PARTICIPANT_SIZE,participant.id===options.selectedId?`${options.teamColor}55`:`${options.teamColor}25`,participant.id===options.selectedId?'#ffffff':options.teamColor)}
  const participantLabels: MapLabel[] = [];
  for(const participant of placed){
    const p=projectBlackGold({x:participant.x!,y:participant.y!},camera,w,h)
    const color=participant.color||options.teamColor
    const selected=participant.id===options.selectedId
    drawPlayerMarker(ctx,p.x,p.y,color,scale,true)
    blocked.push(footprint(p.x,p.y,30*scale))
    if(showLabels||selected){const game=toGamePoint({x:participant.x!,y:participant.y!});participantLabels.push({ anchor:p, title:participant.name, color, selected, subtitle:selected||showCoordinates?`X:${game.x}  Y:${game.y}`:undefined })}
  }
  participantLabels.sort((a,b)=>Number(b.selected)-Number(a.selected))
  objectiveLabels.sort((a,b)=>Number(Boolean(b.subtitleScale))-Number(Boolean(a.subtitleScale)))
  drawBlackGoldLabels(ctx,w,h,[...participantLabels,...objectiveLabels],blocked)
  if(options.pointer&&camera.zoom>=.2){const x=Math.round(options.pointer.x),y=Math.round(options.pointer.y),p=projectBlackGold({x,y},camera,w,h),size=BGB_TILE_SIZE*camera.zoom,game=toGamePoint({x,y});ctx.strokeStyle='#ffe08a';ctx.lineWidth=2;ctx.strokeRect(p.x-size/2,p.y-size/2,size,size);ctx.fillStyle='#ffe7a8';ctx.font='11px Inter, system-ui';ctx.fillText(`X:${game.x} Y:${game.y}`,p.x+8,p.y-8)}
  if(!options.hideStatus){ctx.fillStyle='rgba(7,10,12,.82)';ctx.fillRect(12,h-38,285,26);ctx.fillStyle='#d7cfba';ctx.font='12px Inter, system-ui';ctx.fillText(`${options.teamName} · ${placed.length} placed · ${Math.round(camera.zoom*100)}%`,22,h-21)}
}
