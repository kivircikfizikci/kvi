import { blackGoldBriefingCopy, type BlackGoldBriefingCopy, type BlackGoldPhaseKey, type BlackGoldRoleKey } from './blackGoldBriefingCopy'

export type BlackGoldBriefingStyle = 'battle' | 'roster'

export interface BlackGoldBriefingMember {
  name: string
  role: string
  roleKey?: BlackGoldRoleKey
  color: string
}

export interface BlackGoldBriefingGroup {
  label: string
  code?: string
  objective: string
  objectiveId?: string
  secondaryObjective?: string
  secondaryObjectiveId?: string
  color: string
  members: BlackGoldBriefingMember[]
}

export interface BlackGoldBriefingPhase {
  time: string
  name: string
  instruction: string
  key?: BlackGoldPhaseKey
  targetTime?: string
}

export interface BlackGoldBriefingData {
  teamName: string
  eventTime: string
  groups: BlackGoldBriefingGroup[]
  reserves: string[]
  phases: BlackGoldBriefingPhase[]
  map?: HTMLCanvasElement
  assets?: {
    skyline?: HTMLImageElement
    oilRefinery?: HTMLImageElement
  }
  locale?: string
}

const GOLD = '#ffc52f'
const ORANGE = '#ff861d'
const BLACK = '#080808'
const PANEL = 'rgba(6, 8, 10, .9)'
const MUTED = '#d7c78c'

const localizedGroupLabel = (group: BlackGoldBriefingGroup, copy: BlackGoldBriefingCopy) => group.code ? `${copy.group} ${group.code}` : group.label
const localizedObjective = (group: BlackGoldBriefingGroup, copy: BlackGoldBriefingCopy) => group.objectiveId ? copy.objectives[group.objectiveId] ?? group.objective : group.objective
const localizedRole = (member: BlackGoldBriefingMember, copy: BlackGoldBriefingCopy) => member.roleKey ? copy.roles[member.roleKey] : member.role
const localizedPhase = (phase: BlackGoldBriefingPhase, copy: BlackGoldBriefingCopy) => {
  if (!phase.key) return phase
  const translated = copy.phases[phase.key]
  return { ...phase, name: translated.name, instruction: translated.instruction.replace('{time}', phase.targetTime ?? '') }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, stroke = GOLD, radius = 16) {
  ctx.save()
  roundedRect(ctx, x, y, width, height, radius)
  ctx.fillStyle = PANEL
  ctx.shadowColor = `${stroke}77`
  ctx.shadowBlur = 18
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.lineWidth = 4
  ctx.strokeStyle = stroke
  ctx.stroke()
  ctx.restore()
}

function fitText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number, startSize: number, weight = 800) {
  let size = startSize
  do {
    ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`
    if (ctx.measureText(value).width <= maxWidth) return size
    size -= 1
  } while (size > 11)
  return size
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, maxWidth: number, size: number, color = '#fff', weight = 800, align: CanvasTextAlign = 'left') {
  ctx.save()
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  fitText(ctx, value, maxWidth, size, weight)
  ctx.fillStyle = color
  ctx.fillText(value, x, y, maxWidth)
  ctx.restore()
}

function drawImageCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const sourceWidth = image.naturalWidth
  const sourceHeight = image.naturalHeight
  const sourceRatio = sourceWidth / sourceHeight
  const targetRatio = width / height
  let sx = 0, sy = 0, sw = sourceWidth, sh = sourceHeight
  if (sourceRatio > targetRatio) { sw = sourceHeight * targetRatio; sx = (sourceWidth - sw) / 2 }
  else { sh = sourceWidth / targetRatio; sy = (sourceHeight - sh) / 2 }
  ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height)
}

function background(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const gradient = ctx.createRadialGradient(width * 0.5, height * 0.28, 20, width * 0.5, height * 0.5, height)
  gradient.addColorStop(0, '#241a0d')
  gradient.addColorStop(0.38, '#11100d')
  gradient.addColorStop(1, '#030404')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,.025)'
  ctx.lineWidth = 1
  for (let x = -height; x < width; x += 34) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + height, height)
    ctx.stroke()
  }
  const plate = ctx.createLinearGradient(0, 0, 180, 180)
  plate.addColorStop(0, '#201b13')
  plate.addColorStop(.55, '#07090b')
  plate.addColorStop(1, '#6d430b')
  ctx.fillStyle = plate
  for (const side of [-1, 1]) {
    ctx.save()
    if (side > 0) { ctx.translate(width, 0); ctx.scale(-1, 1) }
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(180, 0); ctx.lineTo(78, 112); ctx.lineTo(0, 160); ctx.closePath(); ctx.fill()
    ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(190, height); ctx.lineTo(80, height - 108); ctx.lineTo(0, height - 155); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#c78413'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(0, 130); ctx.lineTo(92, 82); ctx.lineTo(170, 0); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, height - 130); ctx.lineTo(92, height - 82); ctx.lineTo(170, height); ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

function industrialSkyline(ctx: CanvasRenderingContext2D, width: number) {
  const glow = ctx.createLinearGradient(0, 0, 0, 118)
  glow.addColorStop(0, '#050505')
  glow.addColorStop(.72, '#291707')
  glow.addColorStop(1, 'rgba(255,161,32,.25)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, 118)
  ctx.save()
  ctx.fillStyle = '#090806'
  ctx.strokeStyle = '#d17a0c'
  ctx.lineWidth = 2
  const tanks = [54, 930]
  for (const x of tanks) {
    ctx.beginPath(); ctx.roundRect(x, 28, 160, 82, 20); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.ellipse(x + 80, 30, 80, 18, 0, Math.PI, 0); ctx.stroke()
    ctx.strokeRect(x + 18, 13, 124, 17)
  }
  for (const [x, h, w] of [[245, 96, 24], [300, 76, 18], [410, 106, 20], [655, 88, 22], [720, 112, 25], [810, 72, 17]] as const) {
    ctx.fillRect(x, 112 - h, w, h)
    ctx.strokeRect(x, 112 - h, w, h)
    ctx.fillRect(x - 8, 112 - h, w + 16, 7)
  }
  ctx.strokeStyle = '#e69b27'
  ctx.beginPath(); ctx.moveTo(0, 92); ctx.lineTo(width, 92); ctx.stroke()
  ctx.restore()
}

function goldBar(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  const fill = ctx.createLinearGradient(x, y, x + width, y)
  fill.addColorStop(0, '#7b4308')
  fill.addColorStop(.18, '#ffc42d')
  fill.addColorStop(.5, '#ffe77d')
  fill.addColorStop(.82, '#e9a414')
  fill.addColorStop(1, '#6d3b06')
  ctx.fillStyle = fill
  ctx.beginPath(); ctx.moveTo(x + 24, y); ctx.lineTo(x + width - 24, y); ctx.lineTo(x + width, y + height / 2); ctx.lineTo(x + width - 24, y + height); ctx.lineTo(x + 24, y + height); ctx.lineTo(x, y + height / 2); ctx.closePath(); ctx.fill()
}

function refineryGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1, color = GOLD) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale)
  ctx.fillStyle = color; ctx.strokeStyle = '#fff0a8'; ctx.lineWidth = 1.5
  ctx.fillRect(0, 30, 82, 32); ctx.strokeRect(0, 30, 82, 32)
  ctx.fillRect(8, 8, 18, 52); ctx.fillRect(33, 0, 16, 60); ctx.fillRect(57, 17, 17, 43)
  ctx.beginPath(); ctx.arc(17, 8, 9, Math.PI, 0); ctx.fill(); ctx.beginPath(); ctx.arc(41, 0, 8, Math.PI, 0); ctx.fill(); ctx.beginPath(); ctx.arc(65, 17, 8, Math.PI, 0); ctx.fill()
  ctx.fillStyle = '#3a2206'; for (const wx of [8, 30, 52]) ctx.fillRect(wx, 40, 13, 12)
  ctx.restore()
}

function header(ctx: CanvasRenderingContext2D, width: number, data: BlackGoldBriefingData, subtitle: string, copy: BlackGoldBriefingCopy) {
  text(ctx, copy.darkWar, width / 2, 48, width - 120, 25, ORANGE, 950, 'center')
  text(ctx, copy.title, width / 2, 94, width - 100, 43, '#fff2c7', 950, 'center')
  text(ctx, `${data.teamName.toUpperCase()}${data.eventTime ? `  |  ${data.eventTime}` : ''}  |  ${subtitle}`, width / 2, 148, width - 100, 20, MUTED, 750, 'center')
}

function groupPanel(ctx: CanvasRenderingContext2D, group: BlackGoldBriefingGroup, x: number, y: number, width: number, height: number, copy: BlackGoldBriefingCopy, compact = false, oilRefinery?: HTMLImageElement) {
  panel(ctx, x, y, width, height, group.color)
  if (!compact) {
    if (oilRefinery) ctx.drawImage(oilRefinery, x + 22, y + 8, 112, 78)
    else refineryGlyph(ctx, x + 28, y + 20, .82)
  }
  const titleX = x + (compact ? 22 : 146)
  text(ctx, localizedGroupLabel(group, copy).toUpperCase(), titleX, y + (compact ? 25 : 36), width - (compact ? 44 : 168), compact ? 25 : 35, '#fff', 950)
  text(ctx, localizedObjective(group, copy).toUpperCase(), titleX, y + (compact ? 54 : 74), width - (compact ? 42 : 168), compact ? 15 : 21, group.color, 850)
  const top = y + (compact ? 68 : 104)
  const availableHeight = Math.max(48, height - (compact ? 78 : 116))
  const lineHeight = Math.min(compact ? 27 : 44, availableHeight / Math.max(1, group.members.length))
  group.members.forEach((member, index) => {
    const rowY = top + (index + .5) * lineHeight
    ctx.strokeStyle = 'rgba(255,255,255,.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 27, rowY + lineHeight / 2)
    ctx.lineTo(x + width - 20, rowY + lineHeight / 2)
    ctx.stroke()
    text(ctx, member.name, x + 20, rowY, width * (compact ? 0.48 : 0.6), compact ? 18 : 27, '#fff', 850)
    text(ctx, localizedRole(member, copy), x + width - 16, rowY, width * (compact ? 0.39 : 0.37), compact ? 12 : 19, '#ffe489', 800, 'right')
  })
}

function tacticalSchematic(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, x: number, y: number, width: number, height: number, copy: BlackGoldBriefingCopy) {
  ctx.save()
  roundedRect(ctx, x, y, width, height, 10)
  ctx.clip()
  const field = ctx.createRadialGradient(x + width / 2, y + height / 2, 30, x + width / 2, y + height / 2, height * 0.7)
  field.addColorStop(0, '#a64912')
  field.addColorStop(0.55, '#6f2b0d')
  field.addColorStop(1, '#32160b')
  ctx.fillStyle = field
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = 'rgba(255,218,147,.17)'
  ctx.lineWidth = 2
  for (let step = 1; step < 4; step += 1) {
    ctx.beginPath()
    ctx.moveTo(x + (width * step) / 4, y)
    ctx.lineTo(x + (width * step) / 4, y + height)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x, y + (height * step) / 4)
    ctx.lineTo(x + width, y + (height * step) / 4)
    ctx.stroke()
  }

  const center = { x: x + width / 2, y: y + height / 2 }
  const positions = [
    { x: x + width * 0.18, y: y + height * 0.15 },
    { x: x + width * 0.15, y: y + height * 0.5 },
    { x: x + width * 0.18, y: y + height * 0.85 },
    { x: x + width * 0.82, y: y + height * 0.15 },
    { x: x + width * 0.85, y: y + height * 0.5 },
    { x: x + width * 0.82, y: y + height * 0.85 },
  ]

  data.groups.slice(0, 6).forEach((group, index) => {
    const point = positions[index]
    const angle = Math.atan2(center.y - point.y, center.x - point.x)
    const start = {
      x: point.x + Math.cos(angle) * 92,
      y: point.y + Math.sin(angle) * 55,
    }
    const end = {
      x: center.x - Math.cos(angle) * 100,
      y: center.y - Math.sin(angle) * 72,
    }
    ctx.save()
    ctx.strokeStyle = group.color
    ctx.fillStyle = group.color
    ctx.shadowColor = group.color
    ctx.shadowBlur = 12
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.quadraticCurveTo((start.x + end.x) / 2, (start.y + end.y) / 2 - 18, end.x, end.y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(end.x - 18 * Math.cos(angle - 0.55), end.y - 18 * Math.sin(angle - 0.55))
    ctx.lineTo(end.x - 18 * Math.cos(angle + 0.55), end.y - 18 * Math.sin(angle + 0.55))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  })

  data.groups.slice(0, 6).forEach((group, index) => {
    const point = positions[index]
    const cardX = point.x - 88
    const cardY = point.y - 55
    ctx.save()
    roundedRect(ctx, cardX, cardY, 176, 110, 15)
    const card = ctx.createLinearGradient(cardX, cardY, cardX, cardY + 110)
    card.addColorStop(0, '#ffad27')
    card.addColorStop(1, '#b64a10')
    ctx.fillStyle = card
    ctx.shadowColor = group.color
    ctx.shadowBlur = 18
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = group.color
    ctx.lineWidth = 4
    ctx.stroke()
    text(ctx, localizedObjective(group, copy).replace(/Oil /i, ''), point.x, cardY + 28, 154, 17, '#17100a', 950, 'center')
    text(ctx, 'REFINERY', point.x, cardY + 57, 145, 20, '#fff7de', 950, 'center')
    if (group.secondaryObjective) text(ctx, group.secondaryObjective, point.x, cardY + 83, 150, 11, '#2b1608', 850, 'center')
    roundedRect(ctx, point.x - 55, cardY + 91, 110, 35, 12)
    ctx.fillStyle = group.color
    ctx.shadowColor = group.color
    ctx.shadowBlur = 10
    ctx.fill()
    ctx.shadowBlur = 0
    text(ctx, localizedGroupLabel(group, copy).toUpperCase(), point.x, cardY + 108, 100, 16, '#090909', 950, 'center')
    ctx.restore()
  })

  ctx.save()
  roundedRect(ctx, center.x - 102, center.y - 72, 204, 144, 20)
  ctx.fillStyle = '#f07a17'
  ctx.shadowColor = GOLD
  ctx.shadowBlur = 28
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#ffe26d'
  ctx.lineWidth = 5
  ctx.stroke()
  text(ctx, copy.objectives['rare-earth-factory'], center.x, center.y - 18, 184, 18, '#1b0d04', 950, 'center')
  text(ctx, copy.roles.centerCrew.toUpperCase(), center.x, center.y + 28, 150, 14, '#331605', 900, 'center')
  ctx.restore()
  ctx.restore()
}

function reservePanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, x: number, y: number, width: number, height: number, copy: BlackGoldBriefingCopy) {
  panel(ctx, x, y, width, height)
  text(ctx, copy.reserves, x + width / 2, y + 42, width - 60, 38, '#fff4ca', 950, 'center')
  text(ctx, copy.leadershipNote, x + width / 2, y + 76, width - 80, 16, MUTED, 700, 'center')
  if (height < 260) {
    const columnWidth = (width - 40) / 5
    for (let index = 0; index < 10; index += 1) {
      const column = index % 5
      const row = Math.floor(index / 5)
      const rowX = x + 20 + column * columnWidth
      const rowY = y + 112 + row * 38
      text(ctx, `R${index + 1}`, rowX, rowY, 34, 15, GOLD, 900)
      text(ctx, data.reserves[index] ?? '—', rowX + 38, rowY, columnWidth - 44, 15, '#fff', 800)
      ctx.strokeStyle = 'rgba(255,197,47,.42)'
      ctx.beginPath()
      ctx.moveTo(rowX, rowY + 17)
      ctx.lineTo(rowX + columnWidth - 10, rowY + 17)
      ctx.stroke()
    }
    return
  }
  const columnWidth = (width - 70) / 2
  for (let index = 0; index < 10; index += 1) {
    const column = index < 5 ? 0 : 1
    const row = index % 5
    const rowX = x + 25 + column * (columnWidth + 20)
    const rowY = y + 120 + row * 53
    text(ctx, `R${index + 1}`, rowX, rowY, 42, 17, GOLD, 900)
    text(ctx, data.reserves[index] ?? '—', rowX + 48, rowY, columnWidth - 55, 19, '#fff', 800)
    ctx.strokeStyle = 'rgba(255,197,47,.42)'
    ctx.beginPath()
    ctx.moveTo(rowX, rowY + 22)
    ctx.lineTo(rowX + columnWidth, rowY + 22)
    ctx.stroke()
  }
}

function wrapTextLines(ctx: CanvasRenderingContext2D, value: string, width: number, size: number, maxLines: number, weight: number) {
  const words = value.split(' ')
  const lines: string[] = []
  let line = ''
  ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`
  for (const word of words) {
    const candidate = `${line} ${word}`.trim()
    if (ctx.measureText(candidate).width > width && line) {
      lines.push(line)
      line = word
    } else line = candidate
  }
  if (line) lines.push(line)
  return lines.slice(0, maxLines)
}

function wrappedText(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number, lineHeight: number, maxLines = 3, color = '#eee6d2', weight = 650) {
  wrapTextLines(ctx, value, width, size, maxLines, weight).forEach((row, index) => text(ctx, row, x, y + index * lineHeight, width, size, color, weight))
}

function centeredWrappedText(ctx: CanvasRenderingContext2D, value: string, x: number, centerY: number, width: number, size: number, lineHeight: number, maxLines = 3, color = '#eee6d2', weight = 650) {
  const lines = wrapTextLines(ctx, value, width, size, maxLines, weight)
  const firstY = centerY - ((lines.length - 1) * lineHeight) / 2
  lines.forEach((row, index) => text(ctx, row, x, firstY + index * lineHeight, width, size, color, weight))
}

function sectionTitle(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number) {
  const gradient = ctx.createLinearGradient(x, y, x + width, y)
  gradient.addColorStop(0, '#8b5411')
  gradient.addColorStop(.48, '#ffd45c')
  gradient.addColorStop(1, '#9f5d0d')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.moveTo(x + 26, y)
  ctx.lineTo(x + width, y)
  ctx.lineTo(x + width - 24, y + 48)
  ctx.lineTo(x, y + 48)
  ctx.closePath()
  ctx.fill()
  text(ctx, value, x + width / 2, y + 25, width - 64, 28, '#0c0905', 950, 'center')
}

function mapPanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD)
  text(ctx, copy.tacticalMap, x + width / 2, y + 31, width - 50, 25, '#fff2c7', 950, 'center')
  if (!data.map) return
  ctx.save()
  roundedRect(ctx, x + 14, y + 58, width - 28, height - 72, 10)
  ctx.clip()
  ctx.drawImage(data.map, x + 14, y + 58, width - 28, height - 72)
  ctx.restore()
}

function timelinePanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD)
  text(ctx, copy.timeline, x + width / 2, y + 30, width - 36, 25, '#fff2c7', 950, 'center')
  const phases = data.phases.slice(0, 8).map((phase) => localizedPhase(phase, copy))
  const rowHeight = (height - 62) / Math.max(1, phases.length)
  phases.forEach((phase, index) => {
    const top = y + 58 + index * rowHeight
    text(ctx, phase.time, x + 20, top + 18, 92, 17, GOLD, 950)
    text(ctx, phase.name.toUpperCase(), x + 116, top + 18, width * .34, 16, '#fff', 900)
    wrappedText(ctx, phase.instruction, x + width * .48, top + 12, width * .49 - 24, 13, 16, 3)
    ctx.strokeStyle = 'rgba(255,197,47,.28)'
    ctx.beginPath()
    ctx.moveTo(x + 18, top + rowHeight - 3)
    ctx.lineTo(x + width - 18, top + rowHeight - 3)
    ctx.stroke()
  })
}

function sequencePanel(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height)
  ;[copy.ballOne, copy.ballTwo].forEach((label, index) => {
    const rowY = y + 37 + index * 54
    text(ctx, label, x + 22, rowY, 100, 18, GOLD, 950)
    text(ctx, `${copy.secureBall}  →  ${copy.escortBall}  →  ${copy.yourHq}`, x + 130, rowY, width - 150, 16, '#fff', 900)
  })
}

function rulesPanel(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, '#65db95')
  text(ctx, copy.keyRules, x + width / 2, y + 31, width - 40, 25, '#fff', 950, 'center')
  copy.rules.forEach((rule, index) => {
    const columns = width > 700 ? 2 : 1
    const column = index % columns
    const row = Math.floor(index / columns)
    const columnWidth = (width - 40) / columns
    const rowY = y + 70 + row * 34
    const rowX = x + 22 + column * columnWidth
    text(ctx, '✓', rowX, rowY, 28, 21, '#65db95', 950)
    text(ctx, rule, rowX + 32, rowY, columnWidth - 40, 16, '#fff', 750)
  })
}

function notePanel(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, '#bb76f4')
  text(ctx, copy.groupNote, x + 24, y + 34, 150, 22, '#fff2c7', 950)
  wrappedText(ctx, copy.note, x + 190, y + 24, width - 215, 15, 19, 4, '#fff', 700)
}

function renderCommand(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width, height } = ctx.canvas
  background(ctx, width, height)
  header(ctx, width, data, copy.commandBoard, copy)
  panel(ctx, 50, 180, width - 100, 330, GOLD)
  tacticalSchematic(ctx, data, 68, 198, width - 136, 294, copy)
  sectionTitle(ctx, copy.timeline, 210, 525, 780)
  timelinePanel(ctx, data, copy, 34, 580, width - 68, 350)
  sectionTitle(ctx, copy.teamRoster, 300, 946, 600)
  const gap = 14
  const cardWidth = (width - 72 - gap * 2) / 3
  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 24 + (index % 3) * (cardWidth + gap), 1002 + Math.floor(index / 3) * 150, cardWidth, 136, copy, true))
  reservePanel(ctx, data, 24, 1312, width - 48, 188, copy)
  sequencePanel(ctx, copy, 24, 1518, width - 48, 126)
  rulesPanel(ctx, copy, 24, 1662, width - 48, height - 1686)
}

function renderTactical(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width, height } = ctx.canvas
  background(ctx, width, height)
  header(ctx, width, data, copy.tacticalPlan, copy)
  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 24, 180 + index * 143, 300, 128, copy, true))
  mapPanel(ctx, data, copy, 344, 180, 832, 540)
  timelinePanel(ctx, data, copy, 344, 742, 832, 480)
  sequencePanel(ctx, copy, 344, 1244, 404, 126)
  rulesPanel(ctx, copy, 770, 1244, 406, 180)
  notePanel(ctx, copy, 24, 1444, 1152, 112)
}

function rosterReservePanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 20)
  const titleWidth = 360
  const fill = ctx.createLinearGradient(x + 18, y + 15, x + titleWidth, y + 15)
  fill.addColorStop(0, '#ffcf38'); fill.addColorStop(1, '#b06a08')
  ctx.fillStyle = fill
  ctx.beginPath(); ctx.roundRect(x + 18, y + 14, titleWidth, 70, 10); ctx.lineTo(x + titleWidth - 18, y + 84); ctx.fill()
  text(ctx, copy.reserves, x + 48, y + 50, titleWidth - 70, 38, '#0c0905', 950)
  ctx.strokeStyle = 'rgba(255,197,47,.75)'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(x + titleWidth + 10, y + 82); ctx.lineTo(x + width - 24, y + 82); ctx.stroke()
  const columnWidth = (width - 90) / 2
  for (let index = 0; index < 10; index += 1) {
    const column = index < 5 ? 0 : 1
    const row = index % 5
    const rowX = x + 42 + column * (columnWidth + 22)
    const rowY = y + 128 + row * 48
    text(ctx, `R${index + 1}`, rowX, rowY, 62, 23, GOLD, 950)
    text(ctx, data.reserves[index] ?? '—', rowX + 70, rowY, columnWidth - 78, 27, '#fff', 850)
    ctx.strokeStyle = 'rgba(255,255,255,.34)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(rowX, rowY + 21); ctx.lineTo(rowX + columnWidth, rowY + 21); ctx.stroke()
  }
}

function rosterRoleKey(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 18)
  goldBar(ctx, x + 16, y + 20, 188, 64)
  text(ctx, `${copy.roleKey}:`, x + 110, y + 52, 160, 25, '#0b0905', 950, 'center')
  const definitions: [BlackGoldRoleKey, string][] = [['centerCrew', copy.roleDefinitions.centerCrew], ['captureBuilding', copy.roleDefinitions.captureBuilding], ['holdRefinery', copy.roleDefinitions.holdRefinery], ['supportBuilding', copy.roleDefinitions.supportBuilding]]
  const contentWidth = width - 230
  definitions.forEach(([role, definition], index) => {
    const colWidth = contentWidth / 4
    const left = x + 220 + index * colWidth
    if (index) { ctx.strokeStyle = 'rgba(255,197,47,.7)'; ctx.beginPath(); ctx.moveTo(left, y + 24); ctx.lineTo(left, y + height - 24); ctx.stroke() }
    wrappedText(ctx, `${copy.roles[role]} = ${definition}`, left + 18, y + 37, colWidth - 30, 18, 23, 3, '#fff', 750)
  })
}

function renderRosterBoard(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width, height } = ctx.canvas
  background(ctx, width, height)
  if (data.assets?.skyline) drawImageCover(ctx, data.assets.skyline, 0, 0, width, 122)
  else industrialSkyline(ctx, width)
  const skylineFade = ctx.createLinearGradient(0, 50, 0, 145)
  skylineFade.addColorStop(0, 'rgba(0,0,0,0)')
  skylineFade.addColorStop(1, 'rgba(3,4,4,.96)')
  ctx.fillStyle = skylineFade
  ctx.fillRect(0, 48, width, 105)
  text(ctx, `${copy.title} — ${data.teamName.toUpperCase()}`, width / 2, 126, width - 100, 47, '#fff0bc', 950, 'center')
  goldBar(ctx, 240, 166, width - 480, 58)
  text(ctx, `${data.eventTime || '--:--'}  |  ${copy.starters}  |  10 ${copy.reserves}`, width / 2, 195, width - 520, 25, '#130d05', 950, 'center')
  const gap = 22
  const cardWidth = (width - 74 - gap) / 2
  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 26 + (index % 2) * (cardWidth + gap), 248 + Math.floor(index / 2) * 274, cardWidth, 250, copy, false, data.assets?.oilRefinery))
  rosterReservePanel(ctx, data, copy, 26, 1086, width - 52, 390)
  rosterRoleKey(ctx, copy, 20, 1510, width - 40, 128)
}

function battlefieldLegend(data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const groupLocations = [copy.locations.west, copy.locations.northWest, copy.locations.northEast, copy.locations.east, copy.locations.southEast, copy.locations.southWest]
  const groups = data.groups.slice(0, 6).map((group, index) => ({
    color: group.color,
    label: `${group.code ?? String.fromCharCode(65 + index)} ${copy.refinery}`,
    location: groupLocations[index],
    type: 'refinery' as const,
  }))
  return [
    ...groups,
    { color: GOLD, label: copy.goldenBall, location: copy.locations.center, type: 'ball' as const },
    { color: '#c7cfdd', label: copy.objectives['rare-earth-factory'], location: copy.locations.center, type: 'factory' as const },
    { color: '#65db95', label: copy.objectives['field-hospital-north'], location: copy.locations.northCenter, type: 'hospital' as const },
    { color: '#65db95', label: copy.objectives['field-hospital-south'], location: copy.locations.southCenter, type: 'hospital' as const },
    { color: ORANGE, label: copy.objectives['military-base-north-west'], location: copy.locations.upperLeft, type: 'base' as const },
    { color: ORANGE, label: copy.objectives['military-base-south-east'], location: copy.locations.lowerRight, type: 'base' as const },
    { color: '#ef6666', label: copy.objectives['base-south-west'], location: copy.locations.southWest, type: 'base' as const },
    { color: '#55a8ff', label: copy.objectives['base-north-east'], location: copy.locations.northEast, type: 'base' as const },
  ]
}

function legendIcon(ctx: CanvasRenderingContext2D, type: 'refinery' | 'ball' | 'factory' | 'hospital' | 'base', color: string, x: number, y: number) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.strokeStyle = '#fff2b2'; ctx.lineWidth = 1.2
  if (type === 'refinery') refineryGlyph(ctx, -10, -8, .22, color)
  else if (type === 'ball') { ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke() }
  else if (type === 'hospital') { ctx.beginPath(); ctx.roundRect(-10, -9, 20, 18, 4); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-2, -7, 4, 14); ctx.fillRect(-7, -2, 14, 4) }
  else if (type === 'factory') { ctx.fillRect(-11, -8, 22, 17); ctx.fillRect(-8, -15, 4, 8); ctx.fillRect(1, -13, 4, 6); ctx.strokeRect(-11, -8, 22, 17) }
  else { ctx.beginPath(); ctx.moveTo(-11, 1); ctx.lineTo(0, -10); ctx.lineTo(11, 1); ctx.lineTo(11, 10); ctx.lineTo(-11, 10); ctx.closePath(); ctx.fill(); ctx.stroke() }
  ctx.restore()
}

function battleMapPanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 20)
  if (!data.map) return
  ctx.save(); roundedRect(ctx, x + 16, y + 16, width - 32, height - 32, 10); ctx.clip()
  ctx.drawImage(data.map, x + 16, y + 16, width - 32, height - 32)
  ctx.restore()
}

function battleTimeline(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 22)
  const phases = data.phases.slice(0, 8).map((phase) => localizedPhase(phase, copy))
  const rowHeight = (height - 34) / phases.length
  phases.forEach((phase, index) => {
    const rowY = y + 17 + index * rowHeight
    const centerY = rowY + rowHeight / 2
    const pill = ctx.createLinearGradient(x + 28, rowY, x + 174, rowY)
    pill.addColorStop(0, '#ffca2a'); pill.addColorStop(.55, '#ffe370'); pill.addColorStop(1, '#b76d08')
    ctx.fillStyle = pill; roundedRect(ctx, x + 28, centerY - 25, 148, 50, 10); ctx.fill()
    text(ctx, phase.time, x + 102, centerY, 130, 23, '#0d0a06', 950, 'center')
    text(ctx, phase.name.toUpperCase(), x + 218, centerY, 345, 22, '#fff', 950)
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + 190, centerY - 22); ctx.lineTo(x + 190, centerY + 22); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 566, centerY - 25); ctx.lineTo(x + 566, centerY + 25); ctx.stroke()
    wrappedText(ctx, phase.instruction, x + 592, centerY - 12, width - 620, 18, 22, 2, '#fff', 650)
    if (index < phases.length - 1) { ctx.strokeStyle = 'rgba(255,197,47,.65)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 24, rowY + rowHeight); ctx.lineTo(x + width - 24, rowY + rowHeight); ctx.stroke() }
  })
}

function ballFlowPanel(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 20)
  goldBar(ctx, x + 26, y + 22, width - 52, 62)
  text(ctx, 'BALL FLOW', x + width / 2, y + 53, width - 90, 30, '#0b0905', 950, 'center')
  const labels = [copy.secureBall.replace(' THE BALL', ''), copy.escortBall, copy.yourHq]
  const boxWidth = (width - 128) / 3
  labels.forEach((label, index) => {
    const left = x + 24 + index * (boxWidth + 40)
    roundedRect(ctx, left, y + 130, boxWidth, 70, 12); ctx.fillStyle = '#090b0d'; ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke()
    text(ctx, label, left + boxWidth / 2, y + 166, boxWidth - 18, 23, '#fff', 950, 'center')
    if (index < 2) text(ctx, '→', left + boxWidth + 20, y + 166, 34, 32, GOLD, 950, 'center')
  })
}

function battleRulesPanel(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 20)
  goldBar(ctx, x + 26, y + 22, width - 52, 62)
  text(ctx, copy.keyRules, x + width / 2, y + 53, width - 90, 30, '#0b0905', 950, 'center')
  copy.rules.forEach((rule, index) => {
    const rowY = y + 102 + index * 32
    text(ctx, '✓', x + 38, rowY, 34, 31, GOLD, 950)
    text(ctx, rule, x + 82, rowY, width - 110, 22, '#fff', 800)
  })
}

function battleRoster(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  const gap = 14
  const cardWidth = (width - gap * 2) / 3
  const cardHeight = (height - gap) / 2
  data.groups.slice(0, 6).forEach((group, index) => {
    groupPanel(ctx, group, x + (index % 3) * (cardWidth + gap), y + Math.floor(index / 3) * (cardHeight + gap), cardWidth, cardHeight, copy, true)
  })
}

function battleReserves(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 18)
  goldBar(ctx, x + 15, y + 14, width - 30, 52)
  text(ctx, copy.reserves, x + width / 2, y + 40, width - 48, 25, '#0b0905', 950, 'center')
  const rowHeight = (height - 84) / 10
  for (let index = 0; index < 10; index += 1) {
    const rowY = y + 78 + index * rowHeight + rowHeight / 2
    text(ctx, `R${index + 1}`, x + 22, rowY, 43, 20, GOLD, 950)
    text(ctx, data.reserves[index] ?? '—', x + 68, rowY, width - 88, 19, '#fff', 800)
    if (index < 9) {
      ctx.strokeStyle = 'rgba(255,255,255,.24)'
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(x + 20, rowY + rowHeight / 2); ctx.lineTo(x + width - 18, rowY + rowHeight / 2); ctx.stroke()
    }
  }
}

function compactBattleTimeline(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 20)
  goldBar(ctx, x + 80, y - 30, width - 160, 64)
  text(ctx, copy.timeline, x + width / 2, y + 2, width - 210, 31, '#0b0905', 950, 'center')
  const phases = data.phases.slice(0, 8).map((phase) => localizedPhase(phase, copy))
  const rowHeight = (height - 50) / phases.length
  phases.forEach((phase, index) => {
    const top = y + 40 + index * rowHeight
    const centerY = top + rowHeight / 2
    const pill = ctx.createLinearGradient(x + 18, top, x + 118, top)
    pill.addColorStop(0, '#f2a80f'); pill.addColorStop(.55, '#ffe26a'); pill.addColorStop(1, '#c07708')
    ctx.fillStyle = pill; roundedRect(ctx, x + 18, centerY - 20, 102, 40, 9); ctx.fill()
    text(ctx, phase.time, x + 69, centerY, 88, 20, '#0d0a06', 950, 'center')
    text(ctx, phase.name.toUpperCase(), x + 142, centerY, 213, 19, '#fff', 950)
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 130, centerY - 18); ctx.lineTo(x + 130, centerY + 18); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 365, centerY - 20); ctx.lineTo(x + 365, centerY + 20); ctx.stroke()
    centeredWrappedText(ctx, phase.instruction, x + 379, centerY, width - 395, 16, 18, 3, '#fff', 650)
    if (index < phases.length - 1) {
      ctx.strokeStyle = 'rgba(255,197,47,.55)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(x + 16, top + rowHeight); ctx.lineTo(x + width - 16, top + rowHeight); ctx.stroke()
    }
  })
}

function ballSequence(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, label: string, x: number, y: number, width: number) {
  panel(ctx, x, y, width, 76, GOLD, 15)
  const labelWidth = 132
  goldBar(ctx, x + 14, y + 12, labelWidth, 52)
  text(ctx, `${label}:`, x + 14 + labelWidth / 2, y + 38, labelWidth - 20, 19, '#0b0905', 950, 'center')
  text(ctx, `${copy.secureBall.replace(/ THE BALL$/i, '')}  →  ${copy.escortBall}  →  ${copy.yourHq}`, x + 164, y + 38, width - 182, 20, '#fff', 900)
}

function battleNote(ctx: CanvasRenderingContext2D, copy: BlackGoldBriefingCopy, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height, GOLD, 18)
  goldBar(ctx, x + 24, y + 18, width - 48, 54)
  text(ctx, copy.groupNote, x + width / 2, y + 45, width - 80, 26, '#0b0905', 950, 'center')
  wrappedText(ctx, copy.note, x + 34, y + 92, width - 68, 18, 22, 4, '#fff', 750)
}

function renderBattleOverview(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width, height } = ctx.canvas
  background(ctx, width, height)
  text(ctx, `${copy.title} — ${data.teamName.toUpperCase()}`, width / 2, 48, width - 100, 43, '#fff3d0', 950, 'center')
  text(ctx, `${copy.serverTime} ${data.eventTime || '--:--'}`, width / 2, 104, width - 380, 42, GOLD, 950, 'center')
  battleMapPanel(ctx, data, 18, 145, 760, 500)
  panel(ctx, 795, 145, 387, 500, GOLD, 20)
  goldBar(ctx, 815, 162, 347, 50)
  text(ctx, copy.battlefieldOverview, 988, 187, 315, 22, '#0b0905', 950, 'center')
  battlefieldLegend(data, copy).forEach((row, index) => {
    const rowY = 232 + index * 25
    legendIcon(ctx, row.type, row.color, 822, rowY)
    text(ctx, row.label, 844, rowY, 218, 17, '#fff', 850)
    text(ctx, `(${row.location})`, 1153, rowY, 92, 14, MUTED, 700, 'right')
  })
  panel(ctx, 815, 584, 347, 45, GOLD, 10)
  text(ctx, copy.holdRefineries, 988, 607, 320, 16, GOLD, 900, 'center')

  goldBar(ctx, 280, 665, 640, 62)
  text(ctx, `${copy.teamRoster} — ${data.teamName.toUpperCase()}`, width / 2, 696, 590, 32, '#0b0905', 950, 'center')
  battleRoster(ctx, data, copy, 18, 742, 875, 398)
  battleReserves(ctx, data, copy, 910, 742, 272, 398)

  compactBattleTimeline(ctx, data, copy, 18, 1190, 680, 560)
  ballSequence(ctx, copy, copy.ballOne, 718, 1168, 464)
  ballSequence(ctx, copy, copy.ballTwo, 718, 1256, 464)
  battleRulesPanel(ctx, copy, 718, 1344, 464, 215)
  battleNote(ctx, copy, 718, 1574, 464, 176)
}

export const BLACK_GOLD_BRIEFING_SIZE: Record<BlackGoldBriefingStyle, { width: number; height: number }> = {
  battle: { width: 1200, height: 1800 },
  roster: { width: 1200, height: 1800 },
}

export function renderBlackGoldBriefing(canvas: HTMLCanvasElement, data: BlackGoldBriefingData, style: BlackGoldBriefingStyle) {
  const size = BLACK_GOLD_BRIEFING_SIZE[style]
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { copy } = blackGoldBriefingCopy(data.locale)
  if (style === 'roster') renderRosterBoard(ctx, data, copy)
  else renderBattleOverview(ctx, data, copy)
}
