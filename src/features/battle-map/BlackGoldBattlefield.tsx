import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Check, Clock3, Crosshair, Download, GripVertical, ImageDown, Lock, MapPin, Pencil, RotateCcw, Shuffle, Trash2, Unlock, UserPlus, Users, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { liveQuery } from 'dexie'
import { Badge, Button, Confirm, Input, Modal, NativeSelect } from '../../components/ui'
import { db } from '../../db'
import { usePlannerStore } from '../../store/usePlannerStore'
import type { BlackGoldParticipant, BlackGoldParticipantRole, BlackGoldTeam, BlackGoldTeamId } from '../../types'
import { formatPower, now, uid } from '../../utils/format'
import { BGB_ACTIVE_LIMIT, BGB_GRID_SIZE, BGB_MAP_VERSION, BGB_RESERVE_LIMIT, BGB_TILE_SIZE, blackGoldExportCamera, blackGoldRosterLimitError, clampBlackGoldCoordinate, formatBlackGoldGamePoint, participantAtScreenPoint, type BlackGoldCamera, type BlackGoldPoint, unprojectBlackGold, validateBlackGoldPosition } from './blackGoldGeometry'
import { renderBlackGoldMap } from './blackGoldRenderer'
import { renderBlackGoldBriefing, type BlackGoldBriefingData, type BlackGoldBriefingStyle } from './blackGoldBriefing'
import { blackGoldBriefingCopy, type BlackGoldPhaseKey, type BlackGoldRoleKey } from './blackGoldBriefingCopy'
import { blackGoldRosterIndex } from './blackGoldRoster'
import { useMapPinch, zoomMapBetween } from './useMapPinch'
import { BGB_PRE_START, bgbClock, bgbPhases, blackGoldPlanAt, emptyBlackGoldTeam, formatBgbMinute, normalizeBgbTiming, blackGoldObjectiveName, blackGoldTacticalGroups, generateBlackGoldOpening, moveBlackGoldGroupMember, replaceBlackGoldPlayer, reserveOptions, validateBgbTiming } from './blackGoldStrategy'
import './black-gold.css'
import './black-gold-timeline.css'

const SIDE_COLORS = { red: '#f07370', blue: '#38bdf8' }
const briefingPhaseKeys: BlackGoldPhaseKey[] = ['preStart', 'start', 'objectives', 'centerPrep', 'rareEarth', 'control', 'finalPrep', 'finalPush']
const currentSiteLocale = () => typeof document === 'undefined' ? 'en' : document.documentElement.lang || navigator.language || 'en'
const initialCamera: BlackGoldCamera = { x: 49.5, y: 49.5, zoom: 0.32 }
const clampCenter = (value: number) => Math.max(0, Math.min(BGB_GRID_SIZE - 1, value))
const clampZoom = (value: number) => Math.max(0.025, Math.min(1.2, value))
const zoomLimits = {
  tileX: BGB_TILE_SIZE,
  tileY: BGB_TILE_SIZE,
  clampCenter,
  clampZoom,
}
const createTeams = (): BlackGoldTeam[] => [
  emptyBlackGoldTeam('team-a', now()),
  emptyBlackGoldTeam('team-b', now()),
]

function migrateTeam(record: BlackGoldTeam, fallback: BlackGoldTeam): BlackGoldTeam {
  if (record.mapVersion === BGB_MAP_VERSION) return { ...fallback, ...record }
  return {
    ...fallback,
    ...record,
    mapVersion: BGB_MAP_VERSION,
    side: 'blue',
    ownBase: 'south-west',
    // Old 149 × 149 positions and objectives are not valid on the measured 100 × 100 map.
    // Keep every starter/reserve, but require a fresh opening-plan generation.
    participants: record.participants.map(({ x: _x, y: _y, positionLocked: _locked, ...participant }) => participant),
    strategy: undefined,
    substitutions: undefined,
  }
}

type Mode = 'view' | 'move' | 'place'
type Drag = {
  type: 'pan' | 'move' | 'place' | 'select'
  x: number
  y: number
  camera: BlackGoldCamera
  slotId?: string
  offset?: BlackGoldPoint
}

type TacticalMemberView = {
  id: string
  name: string
  role: string
  selected: boolean
  onSelect: () => void
}

function SortableTacticalMember({ member, groupId, editing }: { member: TacticalMemberView; groupId: string; editing: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: member.id,
    data: { groupId, participantId: member.id },
    disabled: !editing,
  })
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`${member.selected ? 'active' : ''}${editing ? ' draggable' : ''}${isDragging ? ' dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={member.onSelect}
      {...attributes}
      {...listeners}
    >
      {editing && <GripVertical className="bgb-group-grip" aria-hidden="true" />}
      <span>{member.name}</span>
      <small>{member.role}</small>
    </button>
  )
}

function TacticalGroupCard({
  id,
  label,
  objective,
  color,
  members,
  editing,
}: {
  id: string
  label: string
  objective: string
  color: string
  members: TacticalMemberView[]
  editing: boolean
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${id}`, data: { groupId: id }, disabled: !editing })
  return (
    <article ref={setNodeRef} className={`bgb-group-card${editing ? ' editing' : ''}${isOver ? ' drop-target' : ''}`} style={{ '--group-color': color } as CSSProperties}>
      <header>
        <i />
        <span>
          <strong>{label}</strong>
          <small>{objective}</small>
        </span>
        <b>{members.length}</b>
      </header>
      <div>
        <SortableContext items={members.map((member) => member.id)} strategy={verticalListSortingStrategy}>
          {members.map((member) => <SortableTacticalMember key={member.id} member={member} groupId={id} editing={editing} />)}
        </SortableContext>
        {editing && !members.length && <p className="bgb-group-drop-hint">Drop player here</p>}
      </div>
    </article>
  )
}

export function BlackGoldBattlefield({ canEdit = true, locale = currentSiteLocale() }: { canEdit?: boolean; locale?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const briefingCanvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const saveQueue = useRef(Promise.resolve())
  const pendingTeams = useRef(new Map<BlackGoldTeamId, BlackGoldTeam>())
  const teamsRef = useRef<BlackGoldTeam[]>(createTeams())
  const [teams, setTeams] = useState(teamsRef.current)
  const [activeTeamId, setActiveTeamId] = useState<BlackGoldTeamId>('team-a')
  const [resetTarget, setResetTarget] = useState<BlackGoldTeamId>()
  const [loaded, setLoaded] = useState(false)
  const [size, setSize] = useState({ width: 900, height: 580 })
  const [camera, setCamera] = useState(initialCamera)
  const pinch = useMapPinch(setCamera, size, zoomLimits)
  const [minute, setMinute] = useState(BGB_PRE_START)
  const [mode, setMode] = useState<Mode>('view')
  const [selectedId, setSelectedId] = useState<string>()
  const [preview, setPreview] = useState<{
    id: string
    point: BlackGoldPoint
  }>()
  const [message, setMessage] = useState<string>()
  const [playerId, setPlayerId] = useState('')
  const [role, setRole] = useState<BlackGoldParticipantRole>('active')
  const [replacement, setReplacement] = useState<{
    slotId: string
    reserveId: string
  }>()
  const [briefingOpen, setBriefingOpen] = useState(false)
  const [briefingStyle, setBriefingStyle] = useState<BlackGoldBriefingStyle>('roster')
  const [briefingAssets, setBriefingAssets] = useState<NonNullable<BlackGoldBriefingData['assets']>>({})
  const [editingGroups, setEditingGroups] = useState(false)
  const groupSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const players = usePlannerStore((state) => state.players)
  const roster = useMemo(() => blackGoldRosterIndex(players), [players])
  const team = teams.find((item) => item.id === activeTeamId)!
  const side = team.side ?? 'blue'
  const ownBase = team.ownBase ?? 'south-west'
  const teamColor = SIDE_COLORS[side]
  const otherTeam = teams.find((item) => item.id !== activeTeamId)!
  const teamIds = roster.assignedKeys(team.participants)
  const otherIds = roster.assignedKeys(otherTeam.participants)
  const hasOverlap = [...teamIds].some((id) => otherIds.has(id))
  const rosterOptions = loaded ? players.filter((player) => !teamIds.has(roster.playerKey(player)) && !otherIds.has(roster.playerKey(player))).sort((a, b) => b.totalPower - a.totalPower || a.name.localeCompare(b.name)) : []
  const nameOf = (item: BlackGoldParticipant) => roster.resolve(item)?.name ?? item.name
  const powerOf = (item: BlackGoldParticipant) => roster.resolve(item)?.totalPower
  const reserves = team.participants.filter((item) => item.role === 'reserve')
  const availableReserves = reserveOptions(team).filter((item) => {
    const player = roster.resolve(item)
    return !player || !otherIds.has(roster.playerKey(player))
  })
  const hasSubstitutions = Boolean(team.substitutions?.length)
  const editableOpening = canEdit && loaded && !hasSubstitutions
  const plan = useMemo(() => blackGoldPlanAt(team, minute), [team, minute])
  const tacticalGroups = useMemo(
    () =>
      blackGoldTacticalGroups(team).map((group) => ({
        ...group,
        members: group.assignments.flatMap((assignment) => {
          const row = plan.find((item) => item.slot.id === assignment.participantId)
          return row ? [{ assignment, row }] : []
        }),
      })),
    [team, plan],
  )
  const groupBySlot = useMemo(() => new Map(tacticalGroups.flatMap((group) => group.members.map((member) => [member.row.slot.id, group] as const))), [tacticalGroups])
  const selected = plan.find((row) => row.slot.id === selectedId)
  const timing = normalizeBgbTiming(team.timing)
  const phases = bgbPhases(timing)
  const phase = [...phases].reverse().find((item) => item.minute <= minute) ?? phases[0]
  const clock = bgbClock(team.eventTime, Math.max(0, minute), timing.end)
  const remainingAt = (value: number) => formatBgbMinute(Math.max(0, timing.end - value))
  const markers = useMemo(
    () =>
      plan.map((row) => ({
        ...row.slot,
        x: preview?.id === row.slot.id ? preview.point.x : row.point?.x,
        y: preview?.id === row.slot.id ? preview.point.y : row.point?.y,
        name: roster.resolve(row.occupant)?.name ?? row.occupant.name,
      })),
    [plan, roster, preview],
  )
  const routes = plan.flatMap((row) =>
    row.route
      ? [
          {
            ...row.route,
            color: row.slot.color || teamColor,
            highlighted: row.slot.id === selectedId,
          },
        ]
      : [],
  )
  const placed = markers.filter((item) => item.x !== undefined && item.y !== undefined)
  const briefingData = useMemo<BlackGoldBriefingData>(
    () => ({
      teamName: team.name,
      eventTime: team.eventTime,
      locale,
      assets: briefingAssets,
      groups: tacticalGroups.map((group) => {
        const buildingId = group.assignments.find((assignment) => assignment.buildingId)?.buildingId
        return {
          label: group.label,
          code: group.label.replace(/^Group\s+/i, ''),
          objective: group.objective,
          objectiveId: group.id,
          secondaryObjective: buildingId ? blackGoldObjectiveName(buildingId) : undefined,
          secondaryObjectiveId: buildingId,
          color: group.members[0]?.row.slot.color || teamColor,
          members: group.members.map(({ assignment, row }) => {
            const roleKey: BlackGoldRoleKey = assignment.centerCrew ? 'centerCrew' : assignment.buildingAction === 'Capture' ? 'captureBuilding' : assignment.buildingAction === 'Support' ? 'supportBuilding' : 'holdRefinery'
            return {
              name: nameOf(row.occupant),
              color: row.slot.color || teamColor,
              roleKey,
              role: assignment.centerCrew ? 'Center crew' : assignment.buildingAction ? `${assignment.buildingAction} building` : 'Hold refinery',
            }
          }),
        }
      }),
      reserves: reserves.map(nameOf),
      phases: phases.map((item, index) => ({
        time: item.minute === BGB_PRE_START ? 'PRE' : formatBgbMinute(item.minute),
        name: item.name,
        instruction: item.instruction,
        key: briefingPhaseKeys[index],
        targetTime: index === 3 ? formatBgbMinute(timing.center - 2) : index === 6 ? formatBgbMinute(timing.finalPush - 2) : undefined,
      })),
    }),
    [team.name, team.eventTime, tacticalGroups, teamColor, reserves, phases, roster, locale, briefingAssets],
  )

  useEffect(() => {
    let active = true
    const loadImage = (path: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = reject
      image.src = new URL(path, document.baseURI).href
    })
    void Promise.all([
      loadImage('assets/bgb/refinery-skyline.png'),
      loadImage('assets/bgb/oil-refinery.png'),
    ]).then(([skyline, oilRefinery]) => {
      if (active) setBriefingAssets({ skyline, oilRefinery })
    }).catch(() => {
      // Canvas exports keep their built-in vector fallbacks if an asset is unavailable.
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const subscription = liveQuery(() => db.blackGoldTeams.toArray()).subscribe({
      next(records) {
        teamsRef.current = createTeams().map((item) => {
          const saved = pendingTeams.current.get(item.id) ?? records.find((record) => record.id === item.id)
          return saved ? migrateTeam(saved, item) : item
        })
        setTeams(teamsRef.current)
        setLoaded(true)
      },
      error() {
        setMessage('Black Gold plans could not be loaded.')
      },
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size.width * dpr)
    canvas.height = Math.round(size.height * dpr)
    canvas.style.width = `${size.width}px`
    canvas.style.height = `${size.height}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const arrows = plan.flatMap((row) =>
      row.route
        ? [
            {
              ...row.route,
              color: row.slot.color || teamColor,
              highlighted: row.slot.id === selectedId,
            },
          ]
        : [],
    )
    renderBlackGoldMap(ctx, size.width, size.height, camera, markers, {
      selectedId,
      teamColor,
      teamName: team.name,
      routes: arrows,
      objectiveScale: 1.75,
      ownBase,
    })
  }, [size, camera, markers, selectedId, teamColor, team.name, plan, ownBase])

  useEffect(() => {
    if (!briefingOpen || !briefingCanvasRef.current) return
    drawBriefing(briefingCanvasRef.current, briefingStyle)
  }, [briefingOpen, briefingStyle, briefingData])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const zoom = (event: WheelEvent) => {
      event.preventDefault()
      const bounds = canvas.getBoundingClientRect()
      const x = event.clientX - bounds.left
      const y = event.clientY - bounds.top
      const point = { x, y }
      setCamera((current) => zoomMapBetween(current, point, point, event.deltaY > 0 ? 0.82 : 1.22, size, zoomLimits))
    }
    canvas.addEventListener('wheel', zoom, { passive: false })
    return () => canvas.removeEventListener('wheel', zoom)
  }, [size])

  function updateTeam(update: (current: BlackGoldTeam) => BlackGoldTeam) {
    if (!canEdit || !loaded) return
    try {
      const current = teamsRef.current.find((item) => item.id === activeTeamId)!
      const updated = {
        ...update(current),
        mapVersion: BGB_MAP_VERSION,
        updatedAt: now(),
      }
      pendingTeams.current.set(updated.id, updated)
      teamsRef.current = teamsRef.current.map((item) => (item.id === activeTeamId ? updated : item))
      setTeams(teamsRef.current)
      setMessage(undefined)
      saveQueue.current = saveQueue.current
        .then(async () => {
          await db.blackGoldTeams.put(updated)
          window.dispatchEvent(new Event('planner-local-change'))
        })
        .catch(() => setMessage('The change could not be saved.'))
        .finally(() => {
          if (pendingTeams.current.get(updated.id) === updated) pendingTeams.current.delete(updated.id)
        })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The plan could not be updated.')
    }
  }

  function selectMinute(value: number) {
    drag.current = null
    setPreview(undefined)
    setMinute(value)
    setMode('view')
    setMessage(undefined)
  }

  function switchTeam(id: BlackGoldTeamId) {
    setResetTarget(undefined)
    setActiveTeamId(id)
    setEditingGroups(false)
    setPlayerId('')
    setSelectedId(undefined)
    setReplacement(undefined)
    selectMinute(BGB_PRE_START)
  }

  function resetTeam() {
    if (!canEdit || !loaded || resetTarget !== activeTeamId) return
    switchTeam(activeTeamId)
    setRole('active')
    setBriefingOpen(false)
    updateTeam(current => emptyBlackGoldTeam(current.id, now()))
  }

  function addMember() {
    const player = roster.byId.get(playerId)
    const nextRole = hasSubstitutions ? 'reserve' : role
    if (!player || (!editableOpening && nextRole === 'active')) return
    if (!rosterOptions.some((option) => option.id === playerId)) {
      setMessage('This player is already assigned to a match team.')
      return
    }
    const error = blackGoldRosterLimitError(nextRole, team.participants)
    if (error) {
      setMessage(error)
      return
    }
    const stamp = now()
    const participant: BlackGoldParticipant = {
      id: uid(),
      playerId,
      name: player.name,
      role: nextRole,
      color: teamColor,
      createdAt: stamp,
      updatedAt: stamp,
    }
    updateTeam((value) => ({
      ...value,
      participants: [...value.participants, participant],
    }))
    setPlayerId('')
    setSelectedId(nextRole === 'active' ? participant.id : undefined)
  }

  function editRoster(item: BlackGoldParticipant, action: 'remove' | 'swap') {
    if (hasSubstitutions && (item.role === 'active' || action === 'swap' || !reserveOptions(team).includes(item))) return
    const nextRole = item.role === 'active' ? 'reserve' : 'active'
    const error = action === 'swap' && blackGoldRosterLimitError(nextRole, team.participants)
    if (error) {
      setMessage(error)
      return
    }
    updateTeam((value) => ({
      ...value,
      strategy: value.strategy?.filter((assignment) => assignment.participantId !== item.id),
      participants:
        action === 'remove'
          ? value.participants.filter((member) => member.id !== item.id)
          : value.participants.map((member) =>
              member.id === item.id
                ? {
                    ...member,
                    role: nextRole,
                    x: undefined,
                    y: undefined,
                    positionLocked: false,
                    updatedAt: now(),
                  }
                : member,
            ),
    }))
    if (selectedId === item.id) setSelectedId(undefined)
  }

  function generateOpening() {
    if (!editableOpening || hasOverlap || !plan.length) return
    selectMinute(BGB_PRE_START)
    setCamera(blackGoldExportCamera(size.width, size.height))
    updateTeam((current) => ({
      ...current,
      ...generateBlackGoldOpening(current, (item) => powerOf(item) ?? 0),
    }))
  }

  function moveGroupMember(event: DragEndEvent) {
    const participantId = String(event.active.id)
    const sourceGroupId = event.active.data.current?.groupId as string | undefined
    const targetGroupId = event.over?.data.current?.groupId as string | undefined
    if (!sourceGroupId || !targetGroupId || !event.over || event.active.id === event.over.id) return
    const targetParticipantId = String(event.over.id).startsWith('group:') ? undefined : String(event.over.id)
    updateTeam((current) => moveBlackGoldGroupMember(current, participantId, targetGroupId, targetParticipantId))
  }

  function mapPoint(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function updatePosition(id: string, point: BlackGoldPoint) {
    updateTeam((current) => ({
      ...current,
      participants: current.participants.map((item) => (item.id === id ? { ...item, ...point, updatedAt: now() } : item)),
    }))
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const point = mapPoint(event)
    const hit = participantAtScreenPoint(placed, point.x, point.y, camera, size.width, size.height)
    const left = event.button === 0
    if (!left && event.button !== 1 && event.button !== 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pinch.start(event)) {
      drag.current = null
      setPreview(undefined)
      return
    }
    if (left && hit) {
      if (event.pointerType !== 'touch') setSelectedId(hit.id)
      if (mode === 'move' && minute === BGB_PRE_START && editableOpening && !hit.positionLocked) {
        const world = unprojectBlackGold(point.x, point.y, camera, size.width, size.height)
        drag.current = {
          ...point,
          type: 'move',
          camera,
          slotId: hit.id,
          offset: { x: hit.x! - world.x, y: hit.y! - world.y },
        }
      } else if (event.pointerType === 'touch') {
        drag.current = { ...point, type: 'select', camera, slotId: hit.id }
      }
    } else if (left && mode === 'place' && minute === BGB_PRE_START && editableOpening && selected) {
      drag.current = {
        ...point,
        type: 'place',
        camera,
        slotId: selected.slot.id,
      }
    } else {
      drag.current = { ...point, type: 'pan', camera }
    }
  }

  function getPlot(point: BlackGoldPoint, offset?: BlackGoldPoint): BlackGoldPoint {
    const world = unprojectBlackGold(point.x, point.y, camera, size.width, size.height)
    return {
      x: clampBlackGoldCoordinate(world.x + (offset?.x ?? 0)),
      y: clampBlackGoldCoordinate(world.y + (offset?.y ?? 0)),
    }
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (pinch.move(event)) return
    const current = drag.current
    if (!current) return
    const point = mapPoint(event)
    if (current.type === 'select' && Math.hypot(point.x - current.x, point.y - current.y) > 5) {
      current.type = 'pan'
      current.slotId = undefined
    }
    if (current.type === 'pan') {
      setCamera({
        ...current.camera,
        x: clampCenter(current.camera.x - (point.x - current.x) / (BGB_TILE_SIZE * current.camera.zoom)),
        y: clampCenter(current.camera.y - (point.y - current.y) / (BGB_TILE_SIZE * current.camera.zoom)),
      })
    } else if (current.type === 'move' && current.slotId && Math.hypot(point.x - current.x, point.y - current.y) > 3) {
      const next = getPlot(point, current.offset)
      if (!validateBlackGoldPosition(next.x, next.y, placed, current.slotId)) setPreview({ id: current.slotId, point: next })
    }
  }

  function onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    const usedPinch = pinch.end(event)
    const current = drag.current
    drag.current = null
    setPreview(undefined)
    if (usedPinch || !current?.slotId) return
    const point = mapPoint(event)
    const distance = Math.hypot(point.x - current.x, point.y - current.y)
    if (current.type === 'move' || (current.type === 'select' && distance <= 5)) setSelectedId(current.slotId)
    if (current.type === 'select' || !editableOpening || minute !== BGB_PRE_START) return
    if (current.type === 'move' ? distance <= 3 : distance > 5) return
    const next = getPlot(point, current.offset)
    const error = validateBlackGoldPosition(next.x, next.y, placed, current.slotId)
    if (error) {
      setMessage(error)
      return
    }
    updatePosition(current.slotId, next)
    if (current.type === 'place') setMode('move')
  }

  function cancelPointer(event: PointerEvent<HTMLCanvasElement>) {
    pinch.end(event)
    drag.current = null
    setPreview(undefined)
  }

  function confirmReplacement() {
    if (!replacement?.reserveId) return
    updateTeam((current) => replaceBlackGoldPlayer(current, replacement.slotId, replacement.reserveId, minute))
    setReplacement(undefined)
    setMode('view')
  }

  function exportPng() {
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 1200
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    renderBlackGoldMap(ctx, canvas.width, canvas.height, blackGoldExportCamera(canvas.width, canvas.height), markers, {
      exportMode: true,
      teamColor,
      teamName: team.name,
      routes,
      ownBase,
    })
    ctx.fillStyle = 'rgba(7,10,13,.94)'
    ctx.fillRect(0, 0, canvas.width, 70)
    ctx.fillStyle = '#f4f7fb'
    ctx.font = '700 24px Inter, system-ui'
    ctx.fillText(minute === BGB_PRE_START ? `${team.name} · PRE-START · ${phase.name}` : `${team.name} · ${formatBgbMinute(minute)} elapsed · ${clock.remainingLabel} left · ${phase.name}`, 28, 44)
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `kvi-black-gold-${team.id}-${minute}m.png`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  function drawBriefing(canvas: HTMLCanvasElement, style: BlackGoldBriefingStyle) {
    const { copy } = blackGoldBriefingCopy(briefingData.locale)
    const map = document.createElement('canvas')
    map.width = 1200
    map.height = 800
    const mapContext = map.getContext('2d')
    if (mapContext) {
      const briefingCamera = blackGoldExportCamera(map.width, map.height)
      briefingCamera.zoom *= 1.18
      renderBlackGoldMap(mapContext, map.width, map.height, briefingCamera, [], {
        exportMode: true,
        teamColor,
        teamName: team.name,
        ownBase,
        objectiveGroups: Object.fromEntries(tacticalGroups.map((group) => [group.id, group.label])),
        objectiveTitles: {
          ...copy.objectives,
          'oil-refinery-west': `A ${copy.locations.west}`,
          'oil-refinery-north-west': `B ${copy.locations.northWest}`,
          'oil-refinery-north-east': `C ${copy.locations.northEast}`,
          'oil-refinery-east': `D ${copy.locations.east}`,
          'oil-refinery-south-east': `E ${copy.locations.southEast}`,
          'oil-refinery-south-west': `F ${copy.locations.southWest}`,
        },
        baseLabels: { own: copy.ourBase, enemy: copy.enemyBase },
        objectiveScale: 1.8 / 1.18,
        objectiveTitleScale: 2.5,
        objectiveGroupScale: 1.65,
        hideGrid: false,
        hideFieldTint: true,
        hideLandingZones: true,
        hideCoordinates: true,
        hideStatus: true,
      })
    }
    renderBlackGoldBriefing(canvas, { ...briefingData, map }, style)
  }

  function exportBriefing() {
    const canvas = document.createElement('canvas')
    drawBriefing(canvas, briefingStyle)
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `kvi-bgb-${team.id}-${briefingStyle}-briefing.png`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  const teamTabs = (className: string) => (
    <div className={`bgb-team-tabs ${className}`} role="group" aria-label="Match roster">
      {teams.map((item) => (
        <button key={item.id} className={item.id === activeTeamId ? 'active' : ''} aria-pressed={item.id === activeTeamId} onClick={() => switchTeam(item.id)}>
          <span>{item.name}</span>
          <small>{item.eventTime || 'Time not set'}</small>
        </button>
      ))}
    </div>
  )

  return (
    <main className="battle-shell bgb-shell">
      <aside className="map-sidebar bgb-sidebar">
        <header>
          <p className="eyebrow">Black Gold Battlefield</p>
          <h2>{team.name} Plan</h2>
        </header>
        {teamTabs('bgb-team-tabs-sidebar')}
        <section className="bgb-event-time">
          <label>
            <Clock3 />
            Event time
            <Input
              disabled={!canEdit || !loaded}
              type="time"
              value={team.eventTime}
              onChange={(event) => {
                const value = event.target.value
                updateTeam((current) => ({ ...current, eventTime: value }))
              }}
            />
          </label>
          <div>
            <Badge tone="blue">
              {plan.length}/{BGB_ACTIVE_LIMIT} active
            </Badge>
            <Badge tone="muted">
              {reserves.length}/{BGB_RESERVE_LIMIT} reserves
            </Badge>
            {canEdit && <Button className="bgb-reset-team" variant="secondary"
              disabled={!loaded || !(team.participants.length || team.eventTime || team.timing || team.strategy?.length || team.substitutions?.length)}
              onClick={() => setResetTarget(team.id)}>
              <RotateCcw />Reset {team.name}
            </Button>}
          </div>
        </section>
        {canEdit && (
          <section className="map-form bgb-opening">
            <label>
              Battlefield bases
              <Input value="Our X:451 Y:451 · Enemy X:548 Y:548" disabled />
            </label>
            <Button disabled={!editableOpening || !plan.length || hasOverlap} onClick={generateOpening}>
              Generate Opening Plan
            </Button>
            <details className="bgb-timing-settings">
              <summary>Timing settings</summary>
              <div>
                {(
                  [
                    ['objectives', 'Objectives unlock'],
                    ['center', 'Rare Earth Factory'],
                    ['finalPush', 'Final push'],
                    ['end', 'Match end'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label} (min)
                    <Input
                      key={timing[key]}
                      type="number"
                      min="1"
                      max="90"
                      defaultValue={timing[key]}
                      disabled={!editableOpening}
                      onBlur={(event) => {
                        const value = Number(event.target.value)
                        if (value === timing[key]) return
                        const next = { ...timing, [key]: value }
                        if (!validateBgbTiming(next)) {
                          event.target.value = String(timing[key])
                          setMessage('Choose times in order, with room for both preparation phases.')
                          return
                        }
                        selectMinute(Math.min(minute, next.end))
                        updateTeam((current) => ({ ...current, timing: next }))
                      }}
                    />
                  </label>
                ))}
              </div>
            </details>
            {hasSubstitutions && <p>Opening positions are locked while replacements are recorded.</p>}
          </section>
        )}
        {(message || hasOverlap) && (
          <div className="map-message" role="status">
            {message ?? 'Resolve players listed on both teams before generating a plan.'}
          </div>
        )}
        {canEdit && (
          <section className="map-form bgb-add-form">
            <h3>
              Add participant <UserPlus />
            </h3>
            <label>
              Available alliance member
              <NativeSelect disabled={!loaded || !rosterOptions.length} value={rosterOptions.some((player) => player.id === playerId) ? playerId : ''} onChange={(event) => setPlayerId(event.target.value)}>
                <option value="">{!loaded ? 'Loading rosters…' : rosterOptions.length ? 'Select unassigned member' : 'No unassigned members'}</option>
                {rosterOptions.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.name} ({formatPower(player.totalPower)})
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label>
              Roster
              <NativeSelect value={hasSubstitutions ? 'reserve' : role} disabled={hasSubstitutions} onChange={(event) => setRole(event.target.value as BlackGoldParticipantRole)}>
                <option value="active">Starter</option>
                <option value="reserve">Reserve</option>
              </NativeSelect>
            </label>
            <Button disabled={!rosterOptions.some((player) => player.id === playerId)} onClick={addMember}>
              <UserPlus />
              Add to {team.name}
            </Button>
          </section>
        )}
        <section className="bgb-groups-section" aria-label="Tactical group assignments">
          <div className="bgb-groups-heading">
            <h3>
              Tactical groups <span>{tacticalGroups.length || '—'}</span>
            </h3>
            {canEdit && tacticalGroups.some((group) => group.members.length) && (
              <Button
                variant="ghost"
                disabled={!editableOpening}
                onClick={() => {
                  if (!editingGroups) selectMinute(BGB_PRE_START)
                  setEditingGroups((current) => !current)
                }}
              >
                {editingGroups ? <Check /> : <Shuffle />}
                {editingGroups ? 'Done' : 'Edit groups'}
              </Button>
            )}
          </div>
          {editingGroups && <p className="bgb-group-help">Drag a player onto another player to swap them, or drop them into a group with an open slot.</p>}
          <DndContext sensors={groupSensors} collisionDetection={closestCenter} onDragEnd={moveGroupMember}>
            {tacticalGroups.map((group) => (
              <TacticalGroupCard
                key={group.id}
                id={group.id}
                label={group.label}
                objective={group.objective}
                color={group.members[0]?.row.slot.color || teamColor}
                editing={editingGroups && editableOpening}
                members={group.members.map(({ assignment, row }) => ({
                  id: row.slot.id,
                  name: nameOf(row.occupant),
                  role: assignment.centerCrew ? 'Center crew' : assignment.buildingAction ? `${assignment.buildingAction} building` : 'Hold refinery',
                  selected: selectedId === row.slot.id,
                  onSelect: () => {
                    setSelectedId(row.slot.id)
                    const point = row.point
                    if (point)
                      setCamera((current) => ({
                        ...point,
                        zoom: Math.max(current.zoom, 0.28),
                      }))
                  },
                }))}
              />
            ))}
          </DndContext>
          {!tacticalGroups.length && <p className="map-empty">Generate the opening plan to assign Groups A–F.</p>}
        </section>
        <section className="bgb-roster-section">
          <h3>
            Active roster{' '}
            <span>
              {plan.length}/{BGB_ACTIVE_LIMIT}
            </span>
          </h3>
          {plan.map((row) => (
            <div key={row.slot.id} className={`bgb-roster-row ${selectedId === row.slot.id ? 'active' : ''}`}>
              <button
                className="bgb-person"
                aria-pressed={selectedId === row.slot.id}
                onClick={() => {
                  setSelectedId(row.slot.id)
                  const point = row.point
                  if (point)
                    setCamera((current) => ({
                      ...point,
                      zoom: Math.max(current.zoom, 0.28),
                    }))
                }}
              >
                <i style={{ background: row.slot.color || teamColor }} />
                <span>
                  <strong>
                    {nameOf(row.occupant)}
                    {powerOf(row.occupant) != null ? ` (${formatPower(powerOf(row.occupant))})` : ''}
                  </strong>
                  <small>
                    {groupBySlot.get(row.slot.id) ? `${groupBySlot.get(row.slot.id)!.label} · ` : ''}
                    {row.point ? formatBlackGoldGamePoint(row.point) : 'Not placed'}
                  </small>
                </span>
                <MapPin />
              </button>
              {editableOpening && (
                <div className="bgb-row-actions">
                  <button
                    aria-label={`Place ${nameOf(row.slot)}`}
                    title="Set opening position"
                    disabled={row.slot.positionLocked}
                    onClick={() => {
                      selectMinute(BGB_PRE_START)
                      setSelectedId(row.slot.id)
                      setMode('place')
                    }}
                  >
                    <MapPin />
                  </button>
                  <button aria-label={`Move ${nameOf(row.slot)} to reserves`} title="Move to reserves" onClick={() => editRoster(row.slot, 'swap')}>
                    <Users />
                  </button>
                  <button className="danger" aria-label={`Remove ${nameOf(row.slot)}`} onClick={() => editRoster(row.slot, 'remove')}>
                    <Trash2 />
                  </button>
                </div>
              )}
            </div>
          ))}
          {!plan.length && <p className="map-empty">No starters yet.</p>}
        </section>
        <section className="bgb-roster-section">
          <h3>
            Reserves{' '}
            <span>
              {reserves.length}/{BGB_RESERVE_LIMIT}
            </span>
          </h3>
          {reserves.map((item) => {
            const deployment = team.substitutions?.find((change) => change.reserveId === item.id)
            return (
              <div className="bgb-roster-row" key={item.id}>
                <div className="bgb-person">
                  <i style={{ background: item.color || teamColor }} />
                  <span>
                    <strong>
                      {nameOf(item)}
                      {powerOf(item) != null ? ` (${formatPower(powerOf(item))})` : ''}
                    </strong>
                    <small>{deployment ? `Deployed from ${formatBgbMinute(deployment.minute)}` : 'Available reserve'}</small>
                  </span>
                </div>
                {canEdit && !deployment && (
                  <div className="bgb-row-actions">
                    {editableOpening && (
                      <button aria-label={`Move ${nameOf(item)} to starters`} onClick={() => editRoster(item, 'swap')}>
                        <Users />
                      </button>
                    )}
                    <button className="danger" aria-label={`Remove ${nameOf(item)}`} onClick={() => editRoster(item, 'remove')}>
                      <Trash2 />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
          {!reserves.length && <p className="map-empty">No reserves yet.</p>}
          {canEdit && hasSubstitutions && (
            <Button
              className="wide"
              variant="secondary"
              onClick={() =>
                updateTeam((current) => ({
                  ...current,
                  substitutions: current.substitutions?.slice(0, -1),
                }))
              }
            >
              Undo last replacement
            </Button>
          )}
        </section>
      </aside>
      <section className="map-stage">
        {teamTabs('bgb-team-tabs-map')}
        <div className="map-toolbar">
          <div>
            <Button
              variant="secondary"
              aria-label="Zoom in"
              onClick={() =>
                setCamera((current) => ({
                  ...current,
                  zoom: clampZoom(current.zoom * 1.25),
                }))
              }
            >
              <ZoomIn />
            </Button>
            <Button
              variant="secondary"
              aria-label="Zoom out"
              onClick={() =>
                setCamera((current) => ({
                  ...current,
                  zoom: clampZoom(current.zoom / 1.25),
                }))
              }
            >
              <ZoomOut />
            </Button>
            <Button variant="secondary" onClick={() => setCamera(blackGoldExportCamera(size.width, size.height))}>
              <Crosshair />
              Fit
            </Button>
          </div>
          <span>Drag to pan · Pinch or scroll to zoom</span>
          <Button variant="secondary" disabled={!tacticalGroups.length} onClick={() => setBriefingOpen(true)}>
            <ImageDown />
            Briefing Image
          </Button>
          <Button onClick={exportPng}>
            <Download />
            Export PNG
          </Button>
        </div>
        <section className="bgb-timeline" aria-label="Match timeline">
          <div className="bgb-timeline-head">
            <strong>
              {minute === BGB_PRE_START ? 'Before Start' : minute === 0 ? 'Start' : `${clock.remainingLabel} remaining`} · {phase.name}
            </strong>
            <small>
              {clock.start ? `Event starts ${clock.start}` : 'Set an event start time'}
              {minute === BGB_PRE_START ? ' · Opening formation' : ` · +${clock.elapsedLabel} after start${clock.current ? ` · ${clock.current}` : ''}`}
            </small>
          </div>
          <input type="range" min={BGB_PRE_START} max={timing.end} step="1" value={minute} aria-label="Match timeline" aria-valuetext={minute === BGB_PRE_START ? `Before start · ${phase.name}` : `${clock.remainingLabel} remaining · ${clock.elapsedLabel} after start · ${phase.name}`} onChange={(event) => selectMinute(Number(event.target.value))} />
          <div className="bgb-phases">
            {phases.map((item) => (
              <button key={item.index} type="button" aria-pressed={phase.index === item.index} onClick={() => selectMinute(item.minute)}>
                <b>{item.minute === BGB_PRE_START ? 'PRE-START' : item.minute === 0 ? 'START' : `${remainingAt(item.minute)} LEFT`}</b>
                {item.name}
                <small>{item.minute === BGB_PRE_START ? 'Before event start' : `+${formatBgbMinute(item.minute)} from start`}</small>
              </button>
            ))}
          </div>
          <p>{team.strategy?.length ? phase.instruction : 'Generate an opening plan to add positions and tasks to the timeline.'}</p>
        </section>
        {selected && (
          <section className="bgb-selection" aria-label="Selected player assignment">
            <div>
              <strong>{nameOf(selected.occupant)}</strong>
              <small>
                {selected.point ? `${formatBlackGoldGamePoint(selected.point)} · ` : ''}
                {selected.task}
              </small>
            </div>
            <div className="bgb-selection-actions">
              {editableOpening && minute === BGB_PRE_START && selected.point && (
                <>
                  <Button
                    variant="secondary"
                    aria-pressed={Boolean(selected.slot.positionLocked)}
                    onClick={() =>
                      updateTeam((current) => ({
                        ...current,
                        participants: current.participants.map((item) =>
                          item.id === selected.slot.id
                            ? {
                                ...item,
                                positionLocked: !item.positionLocked,
                              }
                            : item,
                        ),
                      }))
                    }
                  >
                    {selected.slot.positionLocked ? <Unlock /> : <Lock />}
                    {selected.slot.positionLocked ? 'Unlock position' : 'Lock position'}
                  </Button>
                  <Button variant="secondary" aria-pressed={mode === 'move'} disabled={selected.slot.positionLocked} onClick={() => setMode(mode === 'move' ? 'view' : 'move')}>
                    <Pencil />
                    Move
                  </Button>
                </>
              )}
              {canEdit && (
                <Button variant="secondary" disabled={minute < 0 || !availableReserves.length} onClick={() => setReplacement({ slotId: selected.slot.id, reserveId: '' })}>
                  <Users />
                  Replace Player
                </Button>
              )}
            </div>
          </section>
        )}
        <div ref={wrapRef} className={`map-canvas-wrap bgb-canvas-wrap mode-${mode === 'move' ? 'edit' : mode}`}>
          <canvas ref={canvasRef} aria-label="Black Gold Battlefield plan map" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={cancelPointer} onLostPointerCapture={cancelPointer} onContextMenu={(event) => event.preventDefault()} />
        </div>
      </section>
      <Modal open={briefingOpen} onOpenChange={setBriefingOpen} title="Export BGB Briefing" wide className="bgb-briefing-modal">
        <div className="bgb-briefing-export">
          <div className="bgb-briefing-style" role="group" aria-label="Briefing image layout">
            <button type="button" className={briefingStyle === 'battle' ? 'active' : ''} aria-pressed={briefingStyle === 'battle'} onClick={() => setBriefingStyle('battle')}>
              <strong>Battle plan</strong>
              <small>Battlefield map, timeline, ball flow and rules</small>
            </button>
            <button type="button" className={briefingStyle === 'roster' ? 'active' : ''} aria-pressed={briefingStyle === 'roster'} onClick={() => setBriefingStyle('roster')}>
              <strong>Team roster</strong>
              <small>Six tactical groups, roles and reserve list</small>
            </button>
          </div>
          <p className="bgb-briefing-language">Output language follows the selected site language.</p>
          <div className="bgb-briefing-preview">
            <canvas ref={briefingCanvasRef} aria-label={`${team.name} ${briefingStyle} briefing preview`} />
          </div>
          <div className="actions">
            <Button variant="secondary" onClick={() => setBriefingOpen(false)}>
              Cancel
            </Button>
            <Button onClick={exportBriefing}>
              <Download />
              Download PNG
            </Button>
          </div>
        </div>
      </Modal>
      <Confirm
        open={canEdit && resetTarget === team.id}
        onOpenChange={open => { if (!open) setResetTarget(undefined) }}
        title={`Reset ${team.name}?`}
        description="This clears the selected team's starters, reserves, positions, tactics, substitutions and event time. Match timings return to their defaults."
        onConfirm={resetTeam}
      />
      <Modal
        open={canEdit && Boolean(replacement)}
        onOpenChange={(open) => {
          if (!open) setReplacement(undefined)
        }}
        title="Replace Player"
      >
        <div className="bgb-replacement">
          <p>
            {selected && nameOf(selected.occupant)} · {team.name} · {minute === BGB_PRE_START ? 'Pre-Start' : formatBgbMinute(minute)}
          </p>
          <p>The reserve takes this slot’s position and remaining tasks from the selected minute.</p>
          <label>
            Available reserve
            <NativeSelect
              value={replacement?.reserveId ?? ''}
              onChange={(event) => {
                const value = event.target.value
                setReplacement((current) => (current ? { ...current, reserveId: value } : undefined))
              }}
            >
              <option value="">Select reserve</option>
              {availableReserves.map((item) => (
                <option key={item.id} value={item.id}>
                  {nameOf(item)} ({formatPower(powerOf(item))})
                </option>
              ))}
            </NativeSelect>
          </label>
          <div className="actions">
            <Button variant="secondary" onClick={() => setReplacement(undefined)}>
              Cancel
            </Button>
            <Button disabled={!replacement?.reserveId} onClick={confirmReplacement}>
              Confirm replacement
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  )
}
