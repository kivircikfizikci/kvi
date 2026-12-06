import { blackGoldBriefingCopy, type BlackGoldBriefingCopy, type BlackGoldPhaseKey, type BlackGoldRoleKey } from './blackGoldBriefingCopy'

export type BlackGoldBriefingStyle = 'command' | 'tactical' | 'battle' | 'roster'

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

function background(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const gradient = ctx.createRadialGradient(width * 0.5, height * 0.3, 20, width * 0.5, height * 0.48, height)
  gradient.addColorStop(0, '#2a1709')
  gradient.addColorStop(0.42, '#0e0c0b')
  gradient.addColorStop(1, '#030303')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  for (let index = 0; index < 55; index += 1) {
    const side = index % 2 ? 1 : -1
    const x = side > 0 ? width - ((index * 47) % 190) : (index * 61) % 190
    const y = (index * 137) % height
    const length = 24 + ((index * 23) % 110)
    ctx.strokeStyle = index % 4 ? 'rgba(255,112,12,.28)' : 'rgba(255,197,47,.45)'
    ctx.lineWidth = 3 + (index % 6)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - side * length, y + length * 0.62)
    ctx.stroke()
  }
  ctx.restore()
}

function header(ctx: CanvasRenderingContext2D, width: number, data: BlackGoldBriefingData, subtitle: string, copy: BlackGoldBriefingCopy) {
  text(ctx, copy.darkWar, width / 2, 48, width - 120, 25, ORANGE, 950, 'center')
  text(ctx, copy.title, width / 2, 94, width - 100, 43, '#fff2c7', 950, 'center')
  text(ctx, `${data.teamName.toUpperCase()}${data.eventTime ? `  |  ${data.eventTime}` : ''}  |  ${subtitle}`, width / 2, 148, width - 100, 20, MUTED, 750, 'center')
}

function groupPanel(ctx: CanvasRenderingContext2D, group: BlackGoldBriefingGroup, x: number, y: number, width: number, height: number, copy: BlackGoldBriefingCopy, compact = false) {
  panel(ctx, x, y, width, height, group.color)
  ctx.fillStyle = group.color
  ctx.fillRect(x + 2, y + 2, 10, height - 4)
  text(ctx, localizedGroupLabel(group, copy).toUpperCase(), x + 28, y + (compact ? 21 : 34), width - 62, compact ? 19 : 30, '#fff', 950)
  text(ctx, localizedObjective(group, copy).toUpperCase(), x + 28, y + (compact ? 46 : 68), width - 55, compact ? 11 : 16, group.color, 850)
  const top = y + (compact ? 62 : 88)
  const availableHeight = Math.max(48, height - (compact ? 70 : 98))
  const lineHeight = Math.min(compact ? 18 : 44, availableHeight / Math.max(1, group.members.length))
  group.members.forEach((member, index) => {
    const rowY = top + (index + .5) * lineHeight
    ctx.strokeStyle = 'rgba(255,255,255,.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 27, rowY + lineHeight / 2)
    ctx.lineTo(x + width - 20, rowY + lineHeight / 2)
    ctx.stroke()
    text(ctx, member.name, x + 30, rowY, width * 0.6, compact ? 13 : 22, '#fff', 800)
    text(ctx, localizedRole(member, copy), x + width - 22, rowY, width * 0.34, compact ? 9 : 14, '#d7c78c', 750, 'right')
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

function wrappedText(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number, lineHeight: number, maxLines = 3, color = '#eee6d2', weight = 650) {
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
  lines.slice(0, maxLines).forEach((row, index) => text(ctx, row, x, y + index * lineHeight, width, size, color, weight))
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

function renderRosterBoard(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width, height } = ctx.canvas
  background(ctx, width, height)
  header(ctx, width, data, `${copy.rosterBoard}  |  ${copy.starters}  |  10 ${copy.reserves}`, copy)
  const gap = 22
  const cardWidth = (width - 74 - gap) / 2
  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 26 + (index % 2) * (cardWidth + gap), 190 + Math.floor(index / 2) * 252, cardWidth, 230, copy))
  reservePanel(ctx, data, 26, 966, width - 52, 388, copy)
  panel(ctx, 26, 1380, width - 52, 150)
  text(ctx, `${copy.roleKey}:`, 50, 1418, 150, 23, GOLD, 950)
  const definitions: [BlackGoldRoleKey, string][] = [['centerCrew', copy.roleDefinitions.centerCrew], ['captureBuilding', copy.roleDefinitions.captureBuilding], ['holdRefinery', copy.roleDefinitions.holdRefinery], ['supportBuilding', copy.roleDefinitions.supportBuilding]]
  definitions.forEach(([role, definition], index) => {
    const column = index % 2
    const row = Math.floor(index / 2)
    text(ctx, `${copy.roles[role]} = ${definition}`, 220 + column * 470, 1415 + row * 48, 440, 16, '#fff', 750)
  })
}

function battlefieldLegend(data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const groupLocations = [copy.locations.west, copy.locations.northWest, copy.locations.northEast, copy.locations.east, copy.locations.southEast, copy.locations.southWest]
  const groups = data.groups.slice(0, 6).map((group, index) => ({
    color: group.color,
    label: `${group.code ?? String.fromCharCode(65 + index)} · ${localizedObjective(group, copy)}`,
    location: groupLocations[index],
  }))
  return [
    ...groups,
    { color: GOLD, label: copy.goldenBall, location: copy.locations.center },
    { color: '#c7cfdd', label: copy.objectives['rare-earth-factory'], location: copy.locations.center },
    { color: '#65db95', label: copy.objectives['field-hospital-north'], location: copy.locations.northCenter },
    { color: '#65db95', label: copy.objectives['field-hospital-south'], location: copy.locations.southCenter },
    { color: ORANGE, label: copy.objectives['military-base-north-west'], location: copy.locations.upperLeft },
    { color: ORANGE, label: copy.objectives['military-base-south-east'], location: copy.locations.lowerRight },
    { color: '#ef6666', label: copy.objectives['base-south-west'], location: copy.locations.southWest },
    { color: '#55a8ff', label: copy.objectives['base-north-east'], location: copy.locations.northEast },
  ]
}

function renderBattleOverview(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, copy: BlackGoldBriefingCopy) {
  const { width } = ctx.canvas
  background(ctx, width, ctx.canvas.height)
  header(ctx, width, data, copy.battlefieldOverview, copy)
  mapPanel(ctx, data, copy, 24, 180, 746, 510)
  panel(ctx, 790, 180, 386, 510)
  text(ctx, copy.battlefieldOverview, 983, 215, 350, 23, GOLD, 950, 'center')
  battlefieldLegend(data, copy).forEach((row, index) => {
    const rowY = 252 + index * 27
    text(ctx, '◆', 810, rowY, 18, 12, row.color, 950)
    text(ctx, row.label, 832, rowY, 250, 13, '#fff', 800)
    text(ctx, `(${row.location})`, 1150, rowY, 92, 12, MUTED, 700, 'right')
  })
  text(ctx, copy.holdRefineries, 983, 654, 330, 17, GOLD, 850, 'center')
  sectionTitle(ctx, copy.teamRoster, 260, 710, 680)
  const gap = 14
  const cardWidth = (width - 72 - gap * 2) / 3
  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 24 + (index % 3) * (cardWidth + gap), 770 + Math.floor(index / 3) * 150, cardWidth, 136, copy, true))
  timelinePanel(ctx, data, copy, 24, 1080, 690, 476)
  sequencePanel(ctx, copy, 734, 1080, 442, 126)
  rulesPanel(ctx, copy, 734, 1224, 442, 188)
  notePanel(ctx, copy, 734, 1430, 442, 126)
}

export const BLACK_GOLD_BRIEFING_SIZE: Record<BlackGoldBriefingStyle, { width: number; height: number }> = {
  command: { width: 1200, height: 1800 },
  tactical: { width: 1200, height: 1600 },
  battle: { width: 1200, height: 1600 },
  roster: { width: 1200, height: 1600 },
}

export function renderBlackGoldBriefing(canvas: HTMLCanvasElement, data: BlackGoldBriefingData, style: BlackGoldBriefingStyle) {
  const size = BLACK_GOLD_BRIEFING_SIZE[style]
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { copy } = blackGoldBriefingCopy(data.locale)
  if (style === 'command') renderCommand(ctx, data, copy)
  else if (style === 'tactical') renderTactical(ctx, data, copy)
  else if (style === 'roster') renderRosterBoard(ctx, data, copy)
  else renderBattleOverview(ctx, data, copy)
}
