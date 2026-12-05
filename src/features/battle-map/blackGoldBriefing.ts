export type BlackGoldBriefingStyle = 'roster' | 'battle'

export interface BlackGoldBriefingMember {
  name: string
  role: string
  color: string
}

export interface BlackGoldBriefingGroup {
  label: string
  objective: string
  secondaryObjective?: string
  color: string
  members: BlackGoldBriefingMember[]
}

export interface BlackGoldBriefingPhase {
  time: string
  name: string
  instruction: string
}

export interface BlackGoldBriefingData {
  teamName: string
  eventTime: string
  groups: BlackGoldBriefingGroup[]
  reserves: string[]
  phases: BlackGoldBriefingPhase[]
  map?: HTMLCanvasElement
}

const GOLD = '#ffc52f'
const ORANGE = '#ff861d'
const BLACK = '#080808'
const PANEL = 'rgba(6, 8, 10, .9)'
const MUTED = '#d7c78c'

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

function header(ctx: CanvasRenderingContext2D, width: number, data: BlackGoldBriefingData, subtitle: string) {
  text(ctx, 'DARK WAR', width / 2, 52, width - 120, 56, ORANGE, 950, 'center')
  text(ctx, 'BLACK & GOLD PLAN', width / 2, 105, width - 100, 42, '#fff2c7', 950, 'center')
  text(ctx, `${data.teamName.toUpperCase()}${data.eventTime ? `  |  ${data.eventTime}` : ''}  |  ${subtitle}`, width / 2, 148, width - 100, 20, MUTED, 750, 'center')
}

function groupPanel(ctx: CanvasRenderingContext2D, group: BlackGoldBriefingGroup, x: number, y: number, width: number, height: number, compact = false) {
  panel(ctx, x, y, width, height, group.color)
  ctx.fillStyle = group.color
  ctx.fillRect(x + 2, y + 2, 10, height - 4)
  text(ctx, group.label.toUpperCase(), x + 28, y + (compact ? 21 : 34), width - 62, compact ? 19 : 30, '#fff', 950)
  text(ctx, group.objective.toUpperCase(), x + 28, y + (compact ? 46 : 68), width - 55, compact ? 11 : 16, group.color, 850)
  const top = y + (compact ? 65 : 100)
  const lineHeight = compact ? 18 : 48
  group.members.forEach((member, index) => {
    const rowY = top + index * lineHeight
    ctx.strokeStyle = 'rgba(255,255,255,.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 27, rowY + lineHeight / 2)
    ctx.lineTo(x + width - 20, rowY + lineHeight / 2)
    ctx.stroke()
    text(ctx, member.name, x + 30, rowY, width * 0.6, compact ? 13 : 22, '#fff', 800)
    text(ctx, member.role, x + width - 22, rowY, width * 0.3, compact ? 9 : 14, '#d7c78c', 750, 'right')
  })
}

function tacticalSchematic(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, x: number, y: number, width: number, height: number) {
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
    text(ctx, group.objective.replace(/Oil /i, ''), point.x, cardY + 28, 154, 17, '#17100a', 950, 'center')
    text(ctx, 'REFINERY', point.x, cardY + 57, 145, 20, '#fff7de', 950, 'center')
    if (group.secondaryObjective) text(ctx, group.secondaryObjective, point.x, cardY + 83, 150, 11, '#2b1608', 850, 'center')
    roundedRect(ctx, point.x - 55, cardY + 91, 110, 35, 12)
    ctx.fillStyle = group.color
    ctx.shadowColor = group.color
    ctx.shadowBlur = 10
    ctx.fill()
    ctx.shadowBlur = 0
    text(ctx, group.label.toUpperCase(), point.x, cardY + 108, 100, 16, '#090909', 950, 'center')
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
  text(ctx, 'RARE EARTH', center.x, center.y - 33, 184, 22, '#1b0d04', 950, 'center')
  text(ctx, 'FACTORY', center.x, center.y + 1, 170, 18, '#fff7cf', 950, 'center')
  text(ctx, 'CENTER CREW', center.x, center.y + 36, 150, 15, '#331605', 900, 'center')
  ctx.restore()
  ctx.restore()
}

function reservePanel(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData, x: number, y: number, width: number, height: number) {
  panel(ctx, x, y, width, height)
  text(ctx, 'RESERVES', x + width / 2, y + 42, width - 60, 38, '#fff4ca', 950, 'center')
  text(ctx, 'Leadership may reassign during the match', x + width / 2, y + 76, width - 80, 16, MUTED, 700, 'center')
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

function renderRoster(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData) {
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  background(ctx, width, height)
  header(ctx, width, data, '20 STARTERS  |  10 RESERVES')
  const margin = 42
  const gap = 18
  const cardWidth = (width - margin * 2 - gap * 2) / 3
  const cardHeight = 372
  data.groups.slice(0, 6).forEach((group, index) => {
    groupPanel(ctx, group, margin + (index % 3) * (cardWidth + gap), 190 + Math.floor(index / 3) * (cardHeight + gap), cardWidth, cardHeight)
  })
  reservePanel(ctx, data, margin, 966, width - margin * 2, height - 1006)
}

function renderBattle(ctx: CanvasRenderingContext2D, data: BlackGoldBriefingData) {
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  background(ctx, width, height)
  header(ctx, width, data, 'BATTLE PLAN')

  data.groups.slice(0, 6).forEach((group, index) => groupPanel(ctx, group, 28, 185 + index * 150, 330, 135, true))

  panel(ctx, 382, 185, 650, 900, ORANGE)
  text(ctx, 'TACTICAL MAP', 707, 217, 580, 25, '#fff2c7', 950, 'center')
  if (data.map) {
    ctx.save()
    roundedRect(ctx, 398, 246, 618, 820, 10)
    ctx.clip()
    ctx.drawImage(data.map, 398, 246, 618, 820)
    ctx.restore()
  }

  panel(ctx, 1056, 185, 356, 900)
  text(ctx, 'TIMELINE & ACTIONS', 1234, 220, 320, 24, GOLD, 950, 'center')
  data.phases.slice(0, 8).forEach((phase, index) => {
    const y = 260 + index * 100
    text(ctx, `${phase.time}  |  ${phase.name.toUpperCase()}`, 1078, y, 310, 17, index === 0 ? '#fff' : GOLD, 900)
    const words = phase.instruction.split(' ')
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const candidate = `${line} ${word}`.trim()
      ctx.font = '700 14px Inter, Arial, sans-serif'
      if (ctx.measureText(candidate).width > 300 && line) {
        lines.push(line)
        line = word
      } else line = candidate
    }
    if (line) lines.push(line)
    lines.slice(0, 3).forEach((value, lineIndex) => text(ctx, value, 1078, y + 28 + lineIndex * 19, 305, 14, '#eee6d2', 650))
    ctx.strokeStyle = 'rgba(255,197,47,.25)'
    ctx.beginPath()
    ctx.moveTo(1078, y + 82)
    ctx.lineTo(1390, y + 82)
    ctx.stroke()
  })

  panel(ctx, 382, 1112, 500, 230, '#66d995')
  text(ctx, 'KEY RULES', 632, 1148, 450, 27, '#fff', 950, 'center')
  ;['Hold assigned objectives.', 'Call for help in alliance chat.', 'Protect your 6 × 6 landing zone.', 'Follow leadership calls.'].forEach((rule, index) => {
    text(ctx, '✓', 414, 1192 + index * 36, 30, 22, '#66d995', 950)
    text(ctx, rule, 448, 1192 + index * 36, 400, 17, '#fff', 750)
  })

  panel(ctx, 906, 1112, 506, 230, '#9d68f5')
  text(ctx, 'GROUP LOGIC', 1159, 1148, 450, 27, '#fff', 950, 'center')
  text(ctx, 'Groups A–F hold their assigned refinery.', 934, 1194, 450, 17, '#fff', 750)
  text(ctx, 'Center crew takes the Rare Earth Factory.', 934, 1230, 450, 17, '#fff', 750)
  text(ctx, 'Building crew captures on unlock.', 934, 1266, 450, 17, '#fff', 750)
  text(ctx, 'Reserves inherit the replaced player slot.', 934, 1302, 450, 17, '#fff', 750)

  reservePanel(ctx, data, 28, 1370, width - 56, height - 1400)
}

export const BLACK_GOLD_BRIEFING_SIZE: Record<BlackGoldBriefingStyle, { width: number; height: number }> = {
  roster: { width: 1200, height: 1600 },
  battle: { width: 1440, height: 1800 },
}

export function renderBlackGoldBriefing(canvas: HTMLCanvasElement, data: BlackGoldBriefingData, style: BlackGoldBriefingStyle) {
  const size = BLACK_GOLD_BRIEFING_SIZE[style]
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (style === 'roster') renderRoster(ctx, data)
  else renderBattle(ctx, data)
}
