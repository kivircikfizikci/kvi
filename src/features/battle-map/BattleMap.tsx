import { CalendarRange, Coins, Crosshair, Download, LocateFixed, Move, Pencil, RotateCcw, Save, Scan, Sparkles, Trash2, Undo2, Unlock, Zap, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Button, NativeSelect } from '../../components/ui'
import { db } from '../../db'
import type { MapTower, StateAllianceRanking, TerritoryBoundary } from '../../types'
import { CAPITAL, clampCoordinate, exportCamera, project, TILE_HEIGHT, TILE_WIDTH, unproject, type Camera, type MapPoint, type Rect, type TerritoryPoint } from './mapGeometry'
import { fixedSpriteWidth, prepareTerritoryBoundaryGeometry, renderBattleMap } from './mapRenderer'
import { BlackGoldBattlefield } from './BlackGoldBattlefield'
import { SupremacyMap } from './SupremacyMap'
import { capturedPositionForMember, hivePlacementForMember, type HiveMemberIdentity } from './hiveFindMe'
import { useMapPinch, zoomMapBetween } from './useMapPinch'
import { useHivePlanner } from './useHivePlanner'
import { HivePanel } from './HivePanel'
import { adjustHiveArea, boundsBetween, chamberBounds, dragHiveShelter, hiveAreaHandle, hiveSettingsError, type HiveAreaChange, type HiveAreaHandle } from './hiveLayout'
import { boundaryCellForPoint, cellsToRuns, paintBoundaryCell, paintBoundaryCells, paintBoundaryPath, polygonToBoundaryCells, rectangleBoundaryCells, runsToCells, upsertTerritoryBoundary, validateTerritoryCells } from './territoryBoundaries'
import { territoryDisplayName, watchMapBuildingAssets } from './mapBuildingAssets'
import { ACTIVE_MAP_SEASON, MAP_SEASONS, mapSeason, mergeSeasonBoundaries } from './mapSeasons'
import { TERRITORY_GOLD_SAND_PER_HOUR, TERRITORY_STRATEGY_VERSION, optimizeTerritoryOwnership, resolveCapitalOwner, resetTerritoryOwnership, territoryIncomeRows, territoryAllianceColor } from './territoryEconomy'
import './battle-map.css'
import './territory-map.css'
import './hive-planner.css'

const defaultCamera: Camera = { x: 501.5, y: 499.5, zoom: .075 }
const KVI_BOUNDARY_ADMIN_UID = '1025967256000716'
const clampCenter = (value: number) => Math.max(0, Math.min(999, value))
const clampZoom = (value: number) => Math.max(.008, Math.min(1, value))
const zoomLimits = { tileX: TILE_WIDTH, tileY: -TILE_HEIGHT, clampCenter, clampZoom }
const allianceKey = (alliance: Pick<StateAllianceRanking,'uid'|'tag'|'name'>) => alliance.uid || `${alliance.tag}|${alliance.name}`
const sameTerritoryOwner = (a?: TerritoryBoundary['owner'], b?: TerritoryBoundary['owner']) => Boolean(a && b &&
  (a.allianceUid && b.allianceUid ? a.allianceUid === b.allianceUid : a.tag === b.tag && a.name === b.name))
function defaultAllianceColor(value: string) {
  return territoryAllianceColor(value)
}

function fitHive(bounds: Rect, width: number, height: number): Camera {
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    zoom: clampZoom(Math.min(
      width * .88 / ((bounds.maxX - bounds.minX + 1) * TILE_WIDTH),
      height * .85 / ((bounds.maxY - bounds.minY + 1) * TILE_HEIGHT),
    )),
  }
}

function GameMap({ hiveMode, canEdit, currentMember, publicViewer = false }: {
  hiveMode: boolean; canEdit: boolean; currentMember?: HiveMemberIdentity; publicViewer?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    x: number; y: number; pointerId: number; camera: Camera; start: MapPoint
    mode: ReturnType<typeof useHivePlanner>['mode']; navigationOnly: boolean; canPan: boolean
    handle?: HiveAreaHandle; chamberOffset?: MapPoint; boundaryPaintAction?: 'add' | 'remove'; boundaryLastCell?: MapPoint
    boundaryRectangleStart?: MapPoint; boundaryStrokeBase?: MapPoint[]
    shelterId?: string
  } | null>(null)
  const fitted = useRef(false)
  const boundaryInitialized = useRef(false)
  const wheelFrame = useRef<number | null>(null)
  const pendingWheel = useRef<{ point: MapPoint; factor: number } | null>(null)
  const [preview, setPreview] = useState<HiveAreaChange>()
  const [shelterPreview, setShelterPreview] = useState<{ id: string; point: MapPoint; swapId?: string; invalid: boolean }>()
  const [chamberPreview, setChamberPreview] = useState<MapPoint>()
  const [middlePan, setMiddlePan] = useState(false)
  const [showPower, setShowPower] = useState(false)
  const [showAllianceMembers, setShowAllianceMembers] = useState(true)
  const [selectedSeasonId, setSelectedSeasonId] = useState(ACTIVE_MAP_SEASON.id)
  const activeSeason = mapSeason(selectedSeasonId)
  const ownershipEnabled = !publicViewer && activeSeason.ownership === 'live'
  const territories = activeSeason.territories
  const seasonLegend = useMemo(() => [1, 2, 3, 4, 5, 6].map(level => ({
    level,
    names: [...new Set(territories.filter(territory => territory.level === level)
      .map(territoryDisplayName))].join(' / '),
  })), [territories])
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState(defaultCamera)
  const pinch = useMapPinch(setCamera, size, zoomLimits)
  const hive = useHivePlanner(canEdit, hiveMode)
  const [towers, setTowers] = useState<MapTower[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const [myPosition, setMyPosition] = useState<MapTower>()
  const [findMessage, setFindMessage] = useState<string>()
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [boundaries, setBoundaries] = useState<TerritoryBoundary[]>([])
  const [boundaryTerritoryId, setBoundaryTerritoryId] = useState(ACTIVE_MAP_SEASON.territories[0].id)
  const [boundaryMode, setBoundaryMode] = useState<'idle' | 'draw' | 'edit'>('idle')
  const [boundaryDraft, setBoundaryDraft] = useState<MapPoint[]>([])
  const [boundaryHistory, setBoundaryHistory] = useState<MapPoint[][]>([])
  const [boundaryError, setBoundaryError] = useState<string>()
  const [pointer, setPointer] = useState<MapPoint>()
  const [boundaryCellSize, setBoundaryCellSize] = useState(1)
  const [boundaryOwnerId, setBoundaryOwnerId] = useState('neutral')
  const [boundaryColor, setBoundaryColor] = useState('#38bdf8')
  const [allianceOptions, setAllianceOptions] = useState<StateAllianceRanking[]>([])
  const [storedCapitalOwner, setCapitalOwner] = useState<TerritoryBoundary['owner'] | null>()
  const capitalOwner = storedCapitalOwner ?? undefined
  const [ownershipStatus, setOwnershipStatus] = useState<'generated' | 'reset'>()
  const [buildingAssetRevision, setBuildingAssetRevision] = useState(0)
  const [boundaryEditingEnabled, setBoundaryEditingEnabled] = useState(false)
  const isKviBoundaryAdmin = canEdit &&
    (currentMember?.uid === KVI_BOUNDARY_ADMIN_UID || currentMember?.id === KVI_BOUNDARY_ADMIN_UID)
  const capitalSelected = boundaryTerritoryId === CAPITAL.id
  const boundaryTerritory = territories.find(item => item.id === boundaryTerritoryId) ?? territories[0]
  const selectedBuilding = capitalSelected ? CAPITAL : boundaryTerritory
  const hiveTowers = useMemo(() => {
    return hive.placements.map(placement => {
      const player = hive.members.get(placement.playerId)
      const departed = hive.rosterLoaded && !player
      return {
        ...placement, id: placement.playerId, name: player?.name ?? placement.name,
        totalPower: player?.totalPower, departed,
        color: departed ? '#ff545d' : placement.manual ? '#f1b968' : '#67c5ea',
        createdAt: '', updatedAt: '',
      }
    })
  }, [hive.placements, hive.members, hive.rosterLoaded])
  const mapTowers = hiveMode
    ? myPosition && !hive.placements.some(placement => placement.playerId === myPosition.id)
      ? [...hiveTowers, myPosition] : hiveTowers
    : !publicViewer && showAllianceMembers ? towers : []
  const visibleTowers = shelterPreview && !shelterPreview.invalid
    ? mapTowers.map(tower => {
        if (tower.id === shelterPreview.id) return { ...tower, ...shelterPreview.point }
        if (tower.id === shelterPreview.swapId) {
          const origin = hiveTowers.find(item => item.id === shelterPreview.id)
          if (origin) return { ...tower, x: origin.x, y: origin.y }
        }
        return tower
      })
    : mapTowers
  const selected = hiveMode ? shelterPreview?.id ?? hive.selectedId : selectedId
  const { bounds, chamber } = hive.settings
  const areaGrip = project({ x: (bounds.minX + bounds.maxX) / 2, y: bounds.maxY + .5 }, camera, size.width, size.height)
  const hasSavedBoundary = boundaries.some(item => item.territoryId === boundaryTerritoryId)
  const incomeRows = useMemo(() => ownershipEnabled
    ? territoryIncomeRows(territories, boundaries, allianceOptions, capitalOwner)
    : [], [allianceOptions, boundaries, capitalOwner, ownershipEnabled, territories])
  const totalGoldSand = incomeRows.reduce((sum, row) => sum + row.totalIncome, 0)

  useEffect(() => watchMapBuildingAssets(() => setBuildingAssetRevision(value => value + 1)), [])

  useEffect(() => {
    if (!boundaries.length) return
    const timer = window.setTimeout(() => prepareTerritoryBoundaryGeometry(boundaries), 0)
    return () => window.clearTimeout(timer)
  }, [boundaries])

  useEffect(() => {
    if (publicViewer) return
    let active = true
    const load = async () => {
      const [profile, roster] = await Promise.all([
        db.allianceProfiles.get('primary'),
        db.stateSnapshots.orderBy('capturedAt').reverse()
          .filter(snapshot => Boolean(snapshot.allianceMembers?.length)).first(),
      ])
      const positions = new Map(profile?.gameObservations?.positions.map(row => [row.uid, row]))
      if (!active) return
      setTowers((roster?.allianceMembers ?? []).flatMap(member => {
        const position = positions.get(member.uid)
        if (!position) return []
        return [{
          id: member.uid,
          name: member.name,
          x: position.x,
          y: position.y,
          color: '#38bdf8',
          createdAt: position.capturedAt,
          updatedAt: position.capturedAt,
        }]
      }))
      setFailed(false)
      setLoaded(true)
    }
    const refresh = () => void load().catch(() => {
      if (active) setFailed(true)
    })
    refresh()
    window.addEventListener('planner-local-change', refresh)
    return () => {
      active = false
      window.removeEventListener('planner-local-change', refresh)
    }
  }, [hiveMode, publicViewer])

  useEffect(() => {
    if (publicViewer) {
      setBoundaries(activeSeason.boundaries)
      return
    }
    let active = true
    const load = async () => {
      const [plan, snapshot] = await Promise.all([
        db.territoryBoundaryPlans.get('primary'),
        db.stateSnapshots.orderBy('capturedAt').reverse().filter(snapshot => Boolean(snapshot.allianceRanking.length)).first(),
      ])
      if (active) {
        const mergedBoundaries = mergeSeasonBoundaries(activeSeason, plan?.boundaries)
        const rankedAlliances = snapshot?.allianceRanking ?? []
        const rankTwo = rankedAlliances.find(alliance => alliance.rank === 2) ?? rankedAlliances[1]
        const resolvedCapitalOwner = ownershipEnabled
          ? resolveCapitalOwner(plan?.capitalOwner, rankTwo, mergedBoundaries)
          : undefined
        const shouldOptimize = ownershipEnabled &&
          plan?.ownershipStatus !== 'reset' && (plan?.ownershipSeasonId !== activeSeason.id ||
            plan?.ownershipStrategyVersion !== TERRITORY_STRATEGY_VERSION)
        const loadedBoundaries = shouldOptimize
          ? optimizeTerritoryOwnership(territories, mergedBoundaries, rankedAlliances)
          : mergedBoundaries
        setBoundaries(loadedBoundaries)
        setAllianceOptions(rankedAlliances)
        setCapitalOwner(resolvedCapitalOwner)
        setOwnershipStatus(ownershipEnabled ? (shouldOptimize ? 'generated' : plan?.ownershipStatus) : undefined)
        if (shouldOptimize && canEdit) {
          const updatedAt = new Date().toISOString()
          await db.territoryBoundaryPlans.put({
            id: 'primary', boundaries: loadedBoundaries, updatedAt,
            ownershipSeasonId: activeSeason.id, ownershipStrategyVersion: TERRITORY_STRATEGY_VERSION,
            ownershipStatus: 'generated', capitalOwner: resolvedCapitalOwner,
          })
          window.dispatchEvent(new Event('planner-local-change'))
        }
        if (!boundaryInitialized.current) {
          const selectedBoundary = loadedBoundaries.find(item => item.territoryId === territories[0].id)
          const selectedAlliance = snapshot?.allianceRanking.find(item => item.uid === selectedBoundary?.owner?.allianceUid ||
            (item.tag === selectedBoundary?.owner?.tag && item.name === selectedBoundary?.owner?.name))
          setBoundaryOwnerId(selectedAlliance ? allianceKey(selectedAlliance) : 'neutral')
          setBoundaryColor(selectedBoundary?.owner?.color ?? '#38bdf8')
          boundaryInitialized.current = true
        }
      }
    }
    const refresh = () => void load()
    refresh()
    window.addEventListener('planner-local-change', refresh)
    return () => { active = false; window.removeEventListener('planner-local-change', refresh) }
  }, [activeSeason, canEdit, ownershipEnabled, publicViewer, territories])

  useEffect(() => {
    if (ownershipEnabled) return
    setBoundaryEditingEnabled(false)
    setBoundaryMode('idle')
    setBoundaryDraft([])
    setBoundaryHistory([])
    setBoundaryError(undefined)
  }, [ownershipEnabled])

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
    if (!hiveMode || !hive.ready || !size.width || fitted.current) return
    fitted.current = true
    setCamera(fitHive(bounds, size.width, size.height))
  }, [bounds, hiveMode, hive.ready, size])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !size.width) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.round(size.width * dpr), height = Math.round(size.height * dpr)
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    canvas.style.width = `${size.width}px`
    canvas.style.height = `${size.height}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    renderBattleMap(ctx, size.width, size.height, camera, visibleTowers, {
      selectedId: selected, pointer: !hiveMode && boundaryEditingEnabled && boundaryMode !== 'idle' ? pointer : undefined,
      territories: !hiveMode ? territories : undefined,
      structures: !hiveMode ? activeSeason.structures : undefined,
      fixedBuildingAssets: !hiveMode ? activeSeason.fixedBuildingAssets : undefined,
      capitalOwner: !hiveMode && ownershipEnabled ? capitalOwner : undefined,
      goldSandRates: !hiveMode && activeSeason.id === 'season-2' ? TERRITORY_GOLD_SAND_PER_HOUR : undefined,
      territoryBoundaries: !hiveMode ? boundaries : undefined,
      territoryEditor: !hiveMode && isKviBoundaryAdmin && boundaryEditingEnabled ? {
        territoryId: boundaryTerritoryId, cells: boundaryDraft, cellSize: boundaryCellSize, active: boundaryMode !== 'idle',
      } : undefined,
      hive: hiveMode ? {
        bounds, chamber, preview, chamberPreview, showPower,
        invalidShelter: shelterPreview?.invalid ? shelterPreview.point : undefined,
        invalidChamber: Boolean(chamberPreview && hiveSettingsError({ ...hive.settings, chamber: chamberPreview })),
        editing: hive.mode === 'edit-area' || Boolean(preview && hive.mode !== 'area'),
      } : undefined,
    })
  }, [size, camera, visibleTowers, selected, hiveMode, bounds, chamber, preview, chamberPreview, shelterPreview, hive.mode, hive.settings, showPower, boundaries, boundaryMode, boundaryDraft, boundaryCellSize, boundaryTerritoryId, pointer, isKviBoundaryAdmin, boundaryEditingEnabled, buildingAssetRevision, territories, activeSeason, capitalOwner])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const factor = event.deltaY > 0 ? .82 : 1.22
      const combinedFactor = (pendingWheel.current?.factor ?? 1) * factor
      pendingWheel.current = { point, factor: Math.max(.65, Math.min(1.55, combinedFactor)) }
      if (wheelFrame.current != null) return
      wheelFrame.current = window.requestAnimationFrame(() => {
        const queued = pendingWheel.current
        pendingWheel.current = null
        wheelFrame.current = null
        if (queued) setCamera(current => zoomMapBetween(current, queued.point, queued.point, queued.factor, size, zoomLimits))
      })
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => {
      canvas.removeEventListener('wheel', wheel)
      if (wheelFrame.current != null) window.cancelAnimationFrame(wheelFrame.current)
      wheelFrame.current = null
      pendingWheel.current = null
    }
  }, [size])

  function worldPoint(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return unproject(event.clientX - box.left, event.clientY - box.top, camera, size.width, size.height)
  }

  function tile(event: PointerEvent<HTMLCanvasElement>) {
    const point = worldPoint(event)
    return { x: clampCoordinate(point.x), y: clampCoordinate(point.y) }
  }

  function boundaryCellAt(event: PointerEvent<HTMLCanvasElement>) {
    return boundaryCellForPoint(worldPoint(event), boundaryCellSize)
  }

  function territoryAtPointer(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const sx = event.clientX - box.left, sy = event.clientY - box.top
    if (ownershipEnabled) {
      const center = project(CAPITAL, camera, size.width, size.height)
      const width = fixedSpriteWidth('capital', camera.zoom)
      const labelY = center.y + width * .34
      if (Math.hypot(center.x - sx, center.y - sy) <= width / 2 ||
          Math.hypot(center.x - sx, labelY - sy) <= 18) return CAPITAL
    }
    return territories.map(territory => ({ territory, point: project(territory, camera, size.width, size.height) }))
      .map(item => ({ ...item, distance: Math.hypot(item.point.x - sx, item.point.y - sy) }))
      .filter(item => item.distance <= 18).sort((a, b) => a.distance - b.distance)[0]?.territory
  }

  function areaChange(start: MapPoint, end: MapPoint, handle: HiveAreaHandle) {
    return adjustHiveArea(bounds, handle, { x: end.x - start.x, y: end.y - start.y })
  }

  function chamberAtPointer(point: MapPoint, offset: MapPoint): MapPoint {
    return { x: point.x - offset.x, y: point.y - offset.y }
  }

  function shelterAt(point: MapPoint) {
    return hiveTowers.find(tower => Math.abs(tower.x - point.x) <= 1 && Math.abs(tower.y - point.y) <= 1)
  }

  function shelterDrop(id: string, point: MapPoint) {
    const target = shelterAt(point)
    const swapId = target && target.id !== id && !target.departed ? target.id : undefined
    return { point: swapId && target ? { x: target.x, y: target.y } : point, swapId }
  }

  function clearPreviews() {
    setPreview(undefined)
    setChamberPreview(undefined)
    setShelterPreview(undefined)
  }

  function startGesture(event: PointerEvent<HTMLCanvasElement>) {
    const middle = event.pointerType === 'mouse' && event.button === 1
    const right = event.pointerType === 'mouse' && event.button === 2
    if (!middle && event.button !== 0 && !(right && !hiveMode && isKviBoundaryAdmin && boundaryEditingEnabled && boundaryMode !== 'idle')) return
    if (middle) event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pinch.start(event)) {
      drag.current = null
      clearPreviews()
      return
    }
    if (!hiveMode && canEdit && !middle && event.button === 0 && !event.shiftKey) {
      const territory = territoryAtPointer(event)
      if (territory) {
        if ('level' in territory && isKviBoundaryAdmin && boundaryEditingEnabled) activateBoundaryTerritory(territory)
        else selectBoundaryTerritory(territory)
        drag.current = null
        return
      }
    }
    if (!hiveMode && isKviBoundaryAdmin && boundaryEditingEnabled && boundaryMode !== 'idle' && !middle) {
      const cell = boundaryCellAt(event)
      const action = right ? 'remove' : 'add'
      setBoundaryHistory(history => [...history, boundaryDraft])
      const rectangle = event.shiftKey
      setBoundaryDraft(cells => paintBoundaryCell(cells, cell, action))
      setBoundaryError(undefined)
      drag.current = {
        x: event.clientX, y: event.clientY, pointerId: event.pointerId, camera,
        start: tile(event), mode: 'pan', navigationOnly: false, canPan: false,
        boundaryPaintAction: action, boundaryLastCell: cell,
        boundaryRectangleStart: rectangle ? cell : undefined,
        boundaryStrokeBase: rectangle ? boundaryDraft : undefined,
      }
      return
    }
    const mode = hiveMode && !middle ? hive.mode : 'pan'
    const start = tile(event)
    const direct = hiveMode && !middle && hive.editable && mode !== 'area'
    const hit = direct ? shelterAt(start) : undefined
    const chamberArea = chamberBounds(chamber)
    const grabbedChamber = direct &&
      start.x >= chamberArea.minX && start.x <= chamberArea.maxX && start.y >= chamberArea.minY && start.y <= chamberArea.maxY
    const margin = hit || grabbedChamber ? Math.min(5, TILE_HEIGHT * camera.zoom * .4) : event.pointerType === 'touch' ? 14 : 8
    const edge = direct ? hiveAreaHandle(bounds, worldPoint(event), {
      x: margin / (TILE_WIDTH * camera.zoom),
      y: margin / (TILE_HEIGHT * camera.zoom),
    }) : undefined
    const onEdge = edge && (edge.x !== 0 || edge.y !== 0)
    const box = event.currentTarget.getBoundingClientRect()
    const onGrip = direct && Math.abs(event.clientX - box.left - areaGrip.x) <= 20 &&
      Math.abs(event.clientY - box.top - areaGrip.y + 18) <= 15
    const canMoveInside = !hit && !grabbedChamber && mode === 'edit-area'
    const handle = onGrip ? { x: 0, y: 0 } as const : (onEdge || canMoveInside ? edge : undefined)
    const navigationOnly = middle
    drag.current = {
      x: event.clientX, y: event.clientY, pointerId: event.pointerId,
      camera, start, mode: navigationOnly ? 'pan' : mode, navigationOnly, handle,
      canPan: middle || event.pointerType === 'touch',
      shelterId: hit && !handle ? hit.id : undefined,
      chamberOffset: grabbedChamber && !handle ? { x: start.x - chamber.x, y: start.y - chamber.y } : undefined,
    }
    if (middle) setMiddlePan(true)
    if (mode === 'area') setPreview({ bounds: boundsBetween(start, start) })
  }

  function pan(event: PointerEvent<HTMLCanvasElement>) {
    if (!hiveMode && boundaryEditingEnabled && boundaryMode !== 'idle') setPointer(worldPoint(event))
    if (pinch.move(event)) return
    const start = drag.current
    if (!start || start.pointerId !== event.pointerId) return
    if (start.boundaryPaintAction) {
      const cell = boundaryCellAt(event)
      if (start.boundaryRectangleStart && start.boundaryStrokeBase) {
        const rectangle = rectangleBoundaryCells(start.boundaryRectangleStart, cell, boundaryCellSize)
        setBoundaryDraft(paintBoundaryCells(start.boundaryStrokeBase, rectangle, start.boundaryPaintAction))
      } else {
        setBoundaryDraft(cells => paintBoundaryPath(cells, start.boundaryLastCell ?? cell, cell, boundaryCellSize, start.boundaryPaintAction!))
      }
      start.boundaryLastCell = cell
      setBoundaryError(undefined)
      return
    }
    if (start.shelterId) {
      const id = start.shelterId
      if (!hive.members.has(id) || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) {
        setShelterPreview(undefined)
        return
      }
      const drop = shelterDrop(id, tile(event))
      if (shelterPreview?.id === id && shelterPreview.point.x === drop.point.x && shelterPreview.point.y === drop.point.y) return
      let invalid = false
      try {
        dragHiveShelter({ ...hive.settings, id: 'primary', placements: hive.placements, updatedAt: '' }, id, drop.point, drop.swapId)
      } catch { invalid = true }
      setShelterPreview({ id, ...drop, invalid })
      return
    }
    if (start.chamberOffset) {
      setChamberPreview(chamberAtPointer(tile(event), start.chamberOffset))
      return
    }
    if (start.mode === 'area') {
      setPreview({ bounds: boundsBetween(start.start, tile(event)) })
      return
    }
    if (start.handle) {
      setPreview(areaChange(start.start, tile(event), start.handle))
      return
    }
    if (start.mode !== 'pan' || !start.canPan) return
    setCamera({
      x: clampCenter(start.camera.x - (event.clientX - start.x) / (TILE_WIDTH * start.camera.zoom)),
      y: clampCenter(start.camera.y + (event.clientY - start.y) / (TILE_HEIGHT * start.camera.zoom)),
      zoom: start.camera.zoom,
    })
  }

  function cancelGesture(event: PointerEvent<HTMLCanvasElement>) {
    pinch.end(event)
    if (drag.current?.pointerId === event.pointerId) {
      drag.current = null
      clearPreviews()
      setMiddlePan(false)
    }
  }

  function endGesture(event: PointerEvent<HTMLCanvasElement>) {
    const wasPinching = pinch.end(event)
    const start = drag.current
    if (!start || start.pointerId !== event.pointerId) return
    drag.current = null
    clearPreviews()
    setMiddlePan(false)
    if (!hiveMode && isKviBoundaryAdmin && boundaryEditingEnabled && boundaryMode !== 'idle' && !wasPinching && event.button === 0) {
      return
    }
    if (!hiveMode && canEdit && boundaryMode === 'idle' && !wasPinching && event.button === 0 &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) {
      const territory = territoryAtPointer(event)
      if (territory) selectBoundaryTerritory(territory)
      return
    }
    if (!hiveMode || wasPinching || start.navigationOnly || event.button !== 0) return
    const point = tile(event)
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 6
    if (start.shelterId) {
      const id = start.shelterId
      hive.setMode('pan')
      hive.setSelectedId(id)
      if (moved && hive.members.has(id)) {
        const drop = shelterDrop(id, point)
        hive.dragShelter(id, drop.point, drop.swapId)
      }
    } else if (start.chamberOffset) {
      hive.placeChamber(chamberAtPointer(point, start.chamberOffset))
    } else if (start.mode === 'area') {
      const area = boundsBetween(start.start, point)
      if (hive.selectArea(area)) setCamera(fitHive(area, size.width, size.height))
    } else if (start.handle) {
      hive.setSelectedId(undefined)
      hive.setMode('edit-area')
      if (!moved) return
      const change = areaChange(start.start, point, start.handle)
      const box = change.bounds
      if (box.minX !== bounds.minX || box.maxX !== bounds.maxX || box.minY !== bounds.minY || box.maxY !== bounds.maxY)
        hive.editArea(change)
    } else if (!moved) {
      hive.chooseTile(point)
    }
  }

  function fitMap() {
    setCamera(hiveMode ? fitHive(bounds, size.width, size.height) :
      exportCamera(towers, size.width, size.height))
  }

  function focusPoint(point: MapPoint, minZoom = .22) {
    setCamera(current => ({
      x: clampCenter(point.x), y: clampCenter(point.y),
      zoom: Math.max(current.zoom, minZoom),
    }))
  }

  function savedOwnerKey(owner?: TerritoryBoundary['owner']) {
    if (!owner) return 'neutral'
    const alliance = allianceOptions.find(item => (owner.allianceUid && item.uid === owner.allianceUid) ||
      (item.tag === owner.tag && item.name === owner.name))
    return alliance ? allianceKey(alliance) : 'neutral'
  }

  function boundaryCells(boundary?: TerritoryBoundary) {
    if (!boundary) return []
    const size = boundary.cellSize ?? 1
    if (boundary.runs?.length) return runsToCells(boundary.runs, size)
    if (boundary.cells?.length) return size === 1 ? structuredClone(boundary.cells) : boundary.cells.flatMap(cell =>
      rectangleBoundaryCells(cell, { x: cell.x + size - 1, y: cell.y + size - 1 }, 1))
    return polygonToBoundaryCells(boundary.points ?? [], 1)
  }

  function activateBoundaryTerritory(territory: TerritoryPoint) {
    const saved = boundaries.find(item => item.territoryId === territory.id)
    setBoundaryTerritoryId(territory.id)
    setBoundaryCellSize(1)
    setBoundaryDraft(boundaryCells(saved))
    setBoundaryHistory([])
    setBoundaryError(undefined)
    setBoundaryOwnerId(savedOwnerKey(saved?.owner))
    setBoundaryColor(saved?.owner?.color ?? '#38bdf8')
    setBoundaryMode(saved ? 'edit' : 'draw')
  }

  function selectBoundaryTerritory(territory: TerritoryPoint | typeof CAPITAL) {
    const owner = territory === CAPITAL ? capitalOwner : boundaries.find(item => item.territoryId === territory.id)?.owner
    setBoundaryTerritoryId(territory.id)
    setBoundaryDraft([])
    setBoundaryHistory([])
    setBoundaryError(undefined)
    setBoundaryOwnerId(savedOwnerKey(owner))
    setBoundaryColor(owner?.color ?? '#38bdf8')
    setBoundaryMode('idle')
  }

  function toggleBoundaryEditing() {
    if (!isKviBoundaryAdmin) return
    setBoundaryEditingEnabled(enabled => {
      if (enabled) {
        setBoundaryMode('idle')
        setBoundaryDraft([])
        setBoundaryHistory([])
        setBoundaryError(undefined)
      }
      return !enabled
    })
  }

  function beginBoundary(mode: 'draw' | 'edit') {
    const saved = boundaries.find(item => item.territoryId === boundaryTerritoryId)
    setBoundaryCellSize(1)
    setBoundaryDraft(mode === 'edit' ? boundaryCells(saved) : [])
    setBoundaryHistory([])
    setBoundaryError(undefined)
    setBoundaryMode(mode)
    focusPoint(boundaryTerritory, .18)
  }

  function undoBoundary() {
    const previous = boundaryHistory.at(-1)
    if (!previous) return
    setBoundaryDraft(previous)
    setBoundaryHistory(history => history.slice(0, -1))
    setBoundaryError(undefined)
  }

  function selectBoundaryOwner(id: string) {
    setBoundaryError(undefined)
    setBoundaryOwnerId(id)
    if (id === 'neutral') return
    const existingColor = savedOwnerKey(capitalOwner) === id ? capitalOwner?.color :
      boundaries.find(item => savedOwnerKey(item.owner) === id)?.owner?.color
    setBoundaryColor(existingColor ?? defaultAllianceColor(id))
  }

  function selectedAllianceOwner() {
    const alliance = allianceOptions.find(item => allianceKey(item) === boundaryOwnerId)
    return alliance ? { allianceUid: alliance.uid || undefined, name: alliance.name, tag: alliance.tag, color: boundaryColor } : undefined
  }

  async function persistBoundaries(
    next: TerritoryBoundary[], updatedAt: string,
    status: 'generated' | 'reset' = ownershipStatus ?? 'generated',
    nextCapitalOwner: TerritoryBoundary['owner'] | null = storedCapitalOwner,
  ) {
    if (!ownershipEnabled) return
    await db.territoryBoundaryPlans.put({
      id: 'primary', boundaries: next, updatedAt, capitalOwner: nextCapitalOwner,
      ownershipSeasonId: activeSeason.id, ownershipStrategyVersion: TERRITORY_STRATEGY_VERSION, ownershipStatus: status,
    })
    setBoundaries(next)
    setCapitalOwner(nextCapitalOwner)
    setOwnershipStatus(status)
    window.dispatchEvent(new Event('planner-local-change'))
  }

  async function optimizeOwnership() {
    if (activeSeason.id !== 'season-2' || !allianceOptions.length) return
    const next = optimizeTerritoryOwnership(territories, boundaries, allianceOptions)
    await persistBoundaries(next, new Date().toISOString(), 'generated')
  }

  async function resetOwnership() {
    if (!window.confirm('Reset all Level 1–5 territory ownership? Level 6 territories and the Capital will remain fixed.')) return
    const next = resetTerritoryOwnership(territories, boundaries)
    await persistBoundaries(next, new Date().toISOString(), 'reset')
    const selected = capitalSelected ? capitalOwner : next.find(item => item.territoryId === boundaryTerritoryId)?.owner
    setBoundaryOwnerId(savedOwnerKey(selected))
    setBoundaryColor(selected?.color ?? '#38bdf8')
  }

  async function saveBoundaryOwnership() {
    const saved = boundaries.find(item => item.territoryId === boundaryTerritoryId)
    if (!saved && !capitalSelected) return
    const updatedAt = new Date().toISOString(), owner = selectedAllianceOwner()
    const recolored = owner ? boundaries.map(item => sameTerritoryOwner(item.owner, owner)
      ? { ...item, owner: { allianceUid: item.owner!.allianceUid, name: item.owner!.name, tag: item.owner!.tag, color: owner.color }, updatedAt } : item) : boundaries
    if (capitalSelected) {
      await persistBoundaries(recolored, updatedAt, ownershipStatus, owner ?? null)
    } else if (saved) {
      await persistBoundaries(upsertTerritoryBoundary(recolored, { ...saved, owner, updatedAt }), updatedAt)
    }
  }

  async function saveBoundary() {
    const error = validateTerritoryCells(boundaryTerritory, boundaryDraft, boundaryCellSize)
    if (error) { setBoundaryError(error); return }
    const updatedAt = new Date().toISOString()
    const owner = selectedAllianceOwner()
    const recolored = owner ? boundaries.map(item => sameTerritoryOwner(item.owner, owner)
      ? { ...item, owner: { allianceUid: item.owner!.allianceUid, name: item.owner!.name, tag: item.owner!.tag, color: owner.color }, updatedAt } : item) : boundaries
    const next = upsertTerritoryBoundary(recolored, {
      territoryId: boundaryTerritoryId, runs: cellsToRuns(boundaryDraft, 1), cellSize: 1,
      cellAnchor: 'center',
      owner,
      updatedAt,
    })
    await persistBoundaries(next, updatedAt)
    setBoundaryMode('idle')
    setBoundaryDraft([])
    setBoundaryHistory([])
  }

  async function deleteBoundary() {
    const updatedAt = new Date().toISOString()
    const next = boundaries.filter(item => item.territoryId !== boundaryTerritoryId)
    await persistBoundaries(next, updatedAt)
    setBoundaryMode('idle')
    setBoundaryDraft([])
    setBoundaryHistory([])
  }

  function findMyPosition() {
    const mine = hivePlacementForMember(hive.placements, currentMember)
    if (mine) {
      setMyPosition(undefined)
      hive.setSelectedId(mine.playerId)
      focusPoint(mine, .38)
      setFindMessage(undefined)
      return
    }
    const captured = capturedPositionForMember(towers, currentMember)
    if (captured) {
      setMyPosition(captured)
      hive.setSelectedId(captured.id)
      focusPoint(captured, .38)
      setFindMessage(undefined)
      return
    }
    setFindMessage('No planned shelter or captured position is available for your account yet.')
  }

  function exportPng() {
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 1200
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const view = hiveMode ? fitHive(bounds, canvas.width, canvas.height) : exportCamera([...towers, ...activeSeason.structures], canvas.width, canvas.height, territories)
    renderBattleMap(ctx, canvas.width, canvas.height, view, mapTowers, {
      exportMode: true, exportTextScale: 2, territoryBoundaries: hiveMode ? undefined : boundaries,
      territories: hiveMode ? undefined : territories,
      structures: hiveMode ? undefined : activeSeason.structures,
      fixedBuildingAssets: hiveMode ? undefined : activeSeason.fixedBuildingAssets,
      capitalOwner: !hiveMode && ownershipEnabled ? capitalOwner : undefined,
      goldSandRates: !hiveMode && activeSeason.id === 'season-2' ? TERRITORY_GOLD_SAND_PER_HOUR : undefined,
      hive: hiveMode ? { bounds, chamber, showPower } : undefined,
    })
    canvas.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = hiveMode ? 'kvi-frankenstein-hive.png' : 'kvi-game-map.png'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  return <main className={`battle-shell${hiveMode ? ' hive-shell' : ''}`}>
    {hiveMode ? <HivePanel hive={hive} member={currentMember} findMessage={findMessage}
      onFindMe={findMyPosition} focus={focusPoint} /> :
    <aside className="map-sidebar">
      <header className="game-map-season-header">
        <small>Season map archive</small>
        <h2>Game Map · {activeSeason.label}</h2>
        <span>{territories.length} territory regions · fixed coordinates and boundaries</span>
      </header>
      <div className="map-season-summary">
        <CalendarRange />
        <span><strong>{activeSeason.label}</strong><small>{activeSeason.active ? 'Active season' : 'Archived season'}</small></span>
      </div>
      <div className="shield-zone-key"><i />Gray zone · Shields unavailable</div>
      <div className="territory-map-key">
        {seasonLegend.map(item => <span key={item.level}><i className={`level-${item.level}`} />Level {item.level} · {item.names}{activeSeason.id === 'season-2' ? ` · +${TERRITORY_GOLD_SAND_PER_HOUR[item.level].toLocaleString()}/h` : ''}</span>)}
      </div>
      {ownershipEnabled && <div className="territory-ownership-key"><i />Region color shows the occupying alliance · gray means neutral</div>}
      {!!activeSeason.structures.length && <div className="season-structure-key">
        <i />
        <span><strong>{activeSeason.structures.length} Merchant Guilds</strong><small>16×16 trade zones · 5×5 buildings block teleport</small></span>
      </div>}
      {ownershipEnabled && <section className="territory-income-panel">
        <header><Coins /><span><strong>Gold Sand income</strong><small>{totalGoldSand.toLocaleString()} / hour across occupied sites</small></span></header>
        <div className="territory-income-list">
          {incomeRows.map(row => <div key={row.key} className="territory-income-row">
            <i style={{ background: row.color }} />
            <span><strong>[{row.tag}] {row.name}</strong><small>{row.territoryCount} territories{row.territoryCount > 6 ? ' · Tech expansion' : ''}{row.capitalIncome ? ' · Capital' : ''}</small></span>
            <b>+{row.totalIncome.toLocaleString()}/h</b>
          </div>)}
          {!incomeRows.length && <div className="territory-income-empty">No occupied territories yet.</div>}
        </div>
      </section>}
      {canEdit && ownershipEnabled && <section className="territory-boundary-editor">
        <div className="territory-boundary-title">
          <span><Pencil />Territory Control</span>
          <Button variant="secondary" aria-pressed={capitalSelected} onClick={() => selectBoundaryTerritory(CAPITAL)}>Capital</Button>
        </div>
        <p className="territory-direct-select">Select a territory building on the map to update its occupying alliance.</p>
        <div className="territory-owner-fields">
          <label>Occupying alliance
            <select value={boundaryOwnerId} onChange={event => selectBoundaryOwner(event.target.value)}>
              <option value="neutral">Neutral / unoccupied</option>
              {allianceOptions.map(alliance => <option key={allianceKey(alliance)} value={allianceKey(alliance)}>
                [{alliance.tag}] {alliance.name}
              </option>)}
            </select>
          </label>
          <label className="territory-color-field">Alliance color
            <input type="color" value={boundaryColor} disabled={boundaryOwnerId === 'neutral'}
              onChange={event => setBoundaryColor(event.target.value)} />
          </label>
        </div>
        <div className="territory-boundary-status">
          <strong>{selectedBuilding.name}</strong>
          <span>X:{selectedBuilding.x} · Y:{selectedBuilding.y}{!capitalSelected && <> · {hasSavedBoundary ? 'Boundary saved' : 'Not drawn'}</>} · {boundaryOwnerId === 'neutral' ? 'Neutral' : 'Occupied'}</span>
        </div>
        <div className="territory-ownership-action">
          <Button variant="secondary" disabled={!capitalSelected && !hasSavedBoundary} onClick={() => void saveBoundaryOwnership()}><Save />Save ownership</Button>
        </div>
        {boundaryMode === 'idle' && boundaryError && <div className="territory-boundary-error">{boundaryError}</div>}
        {isKviBoundaryAdmin && boundaryEditingEnabled && (boundaryMode === 'idle' ? <div className="territory-boundary-actions boundary-unlocked-actions">
          {activeSeason.id === 'season-2' && <Button onClick={() => void optimizeOwnership()} disabled={!allianceOptions.length}><Sparkles />Optimize ownership</Button>}
          {!capitalSelected && <>
            <Button onClick={() => beginBoundary('draw')}><Pencil />Draw new</Button>
            <Button variant="secondary" disabled={!hasSavedBoundary} onClick={() => beginBoundary('edit')}>Edit boundary</Button>
            <Button variant="secondary" disabled={!hasSavedBoundary} onClick={() => void deleteBoundary()}><Trash2 />Delete</Button>
          </>}
          {activeSeason.id === 'season-2' && <Button className="territory-reset-ownership" variant="secondary" onClick={() => void resetOwnership()}><RotateCcw />Reset territory ownership</Button>}
          {activeSeason.id === 'season-2' && <p className="territory-reset-note">Automatic plans use up to 6 territories. Manual technology expansion can assign a 7th territory.</p>}
          {activeSeason.id === 'season-2' && <p className="territory-reset-note">Capture routes start at Level 1. Low-level territories may be released after higher levels unlock.</p>}
          {activeSeason.id === 'season-2' && <p className="territory-reset-note">Reset clears Levels 1–5. Level 6 territories and the Capital stay fixed.</p>}
        </div> : <>
          <p className="territory-boundary-help">Left-click or drag to add cells. Right-click or drag to erase. Hold Shift with either mouse button to fill or erase a rectangle. Middle-drag pans the map.</p>
          <div className="territory-boundary-actions editing">
            <Button onClick={() => void saveBoundary()} disabled={!boundaryDraft.length}><Save />Save boundary</Button>
            <Button variant="secondary" onClick={undoBoundary} disabled={!boundaryHistory.length}><Undo2 />Undo</Button>
            <Button variant="secondary" onClick={() => { setBoundaryMode('idle'); setBoundaryDraft([]); setBoundaryHistory([]); setBoundaryError(undefined) }}>Cancel</Button>
          </div>
          {boundaryError && <div className="territory-boundary-error">{boundaryError}</div>}
          <div className="territory-cell-summary"><strong>{boundaryDraft.length}</strong><span>selected 1×1 coordinate cells</span></div>
        </>)}
      </section>}
      {!publicViewer && <section className="tower-list">
        <h3>Alliance members <span>{towers.length}</span><button type="button" className="member-pin-toggle"
          aria-pressed={showAllianceMembers} onClick={() => setShowAllianceMembers(value => !value)}>
          {showAllianceMembers ? 'Pins on' : 'Pins off'}
        </button></h3>
        {towers.map(tower => <button key={tower.id} type="button"
          className={selectedId === tower.id ? 'active' : ''}
          onClick={() => {
            setSelectedId(tower.id)
            setCamera(current => ({ x: tower.x, y: tower.y, zoom: Math.max(current.zoom, .22) }))
          }}>
          <i style={{ background: tower.color }} />
          <span><strong>{tower.name}</strong><small>X:{tower.x} · Y:{tower.y} · {new Date(tower.updatedAt).toLocaleString()}</small></span>
          <LocateFixed />
        </button>)}
        {failed ? <div className="map-empty">Game positions could not be loaded.</div>
          : loaded && !towers.length && <div className="map-empty">Import an Alliance capture with map coordinates to place members.</div>}
      </section>}
    </aside>}
    <section className="map-stage">
      <div className="map-toolbar">
        <div>
          <Button variant="secondary" aria-label="Zoom in" onClick={() => setCamera(current => ({ ...current, zoom: clampZoom(current.zoom * 1.25) }))}><ZoomIn /></Button>
          <Button variant="secondary" aria-label="Zoom out" onClick={() => setCamera(current => ({ ...current, zoom: clampZoom(current.zoom / 1.25) }))}><ZoomOut /></Button>
          <Button variant="secondary" aria-label={hiveMode ? 'Fit hive area' : 'Fit territory map'} onClick={fitMap}><Crosshair />Fit map</Button>
          {hiveMode && <Button variant="secondary" aria-label="Show power on map" aria-pressed={showPower}
            className="hive-power-toggle" onClick={() => setShowPower(value => !value)}><Zap />Power</Button>}
          {hiveMode && hive.canEdit && <>
            <Button variant="secondary" title="Draw area" aria-label="Draw area" disabled={!hive.editable}
              aria-pressed={hive.mode === 'area'} onClick={() => {
                hive.setSelectedId(undefined)
                hive.setMode(hive.mode === 'area' ? 'pan' : 'area')
              }}><Scan /></Button>
            <Button variant="secondary" title="Undo" aria-label="Undo" disabled={!hive.canUndo}
              onClick={() => void hive.undo()}><Undo2 /></Button>
          </>}
        </div>
        <span>{Math.round(camera.zoom * 100)}% · <span>Middle-drag to pan · Pinch or scroll to zoom</span></span>
        {!hiveMode && ownershipEnabled && isKviBoundaryAdmin && <Button variant="secondary" aria-pressed={boundaryEditingEnabled}
          className="territory-boundary-toggle" onClick={toggleBoundaryEditing}><Pencil />
          {boundaryEditingEnabled ? 'Finish boundary editing' : 'Edit territory boundaries'}
        </Button>}
        <Button onClick={exportPng}><Download />Export PNG</Button>
        {!hiveMode && <label className="map-season-select" title="Map season">
          <CalendarRange />
          <NativeSelect aria-label="Map season" value={selectedSeasonId}
            onChange={event => setSelectedSeasonId(event.target.value)}>
            {MAP_SEASONS.map(season => <option key={season.id} value={season.id}>{season.label}</option>)}
          </NativeSelect>
        </label>}
      </div>
      <div ref={wrapRef} className="map-canvas-wrap">
        <canvas ref={canvasRef} aria-label={hiveMode ? 'Hive plan map' : 'Game map'}
          className={middlePan || chamberPreview || shelterPreview ? 'hive-middle-pan' : hiveMode && hive.mode === 'area' ? 'hive-targeting' : boundaryEditingEnabled && boundaryMode !== 'idle' ? 'territory-drawing' : undefined}
          onPointerDown={startGesture}
          onMouseDown={event => { if (event.button === 1) event.preventDefault() }}
          onAuxClick={event => { if (event.button === 1) event.preventDefault() }}
          onContextMenu={event => { if (!hiveMode && boundaryEditingEnabled && boundaryMode !== 'idle') event.preventDefault() }}
          onPointerMove={pan}
          onPointerUp={endGesture}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={cancelGesture}
        />
        {hiveMode && hive.editable && hive.mode !== 'area' && !preview && !shelterPreview &&
          <span className="hive-area-grip" style={{ left: areaGrip.x, top: areaGrip.y - 18 }}><Move /></span>}
        {hiveMode && hive.canEdit && hive.selectedShelter?.manual && !hive.formerMember && !shelterPreview && hive.mode === 'pan' &&
          <div className="hive-former-action hive-pin-action">
            <strong>{hive.selectedShelter.name}</strong>
            <Button variant="secondary" disabled={!hive.editable} onClick={hive.releaseShelter}>
              <Unlock />Release shelter
            </Button>
          </div>}
        {hiveMode && hive.formerMember && <div className="hive-former-action">
          <span><strong>{hive.formerMember.name}</strong><small>Left the alliance</small></span>
          {hive.canEdit && <Button variant="danger" disabled={!hive.editable} onClick={hive.removeFormerMember}>
            <Trash2 />Remove from map
          </Button>}
        </div>}
      </div>
    </section>
  </main>
}

export function BattleMap({ canEdit = true, currentMember, locale, publicViewer = false }: {
  canEdit?: boolean; currentMember?: HiveMemberIdentity; locale?: string; publicViewer?: boolean
}) {
  const [battlefield, setBattlefield] = useState<'game' | 'hive' | 'black-gold' | 'supremacy'>('game')
  return <div className="battle-map-page">
    <nav className="battlefield-switch" aria-label="Battlefield type">
      <button className={battlefield === 'game' ? 'active' : ''} onClick={() => setBattlefield('game')}>Game Map</button>
      {!publicViewer && <button className={battlefield === 'supremacy' ? 'active' : ''} onClick={() => setBattlefield('supremacy')}>State of Supremacy</button>}
      {!publicViewer && <button className={battlefield === 'hive' ? 'active' : ''} onClick={() => setBattlefield('hive')}>Hive Planner</button>}
      {!publicViewer && <button className={battlefield === 'black-gold' ? 'active' : ''} onClick={() => setBattlefield('black-gold')}>Black Gold Battlefield</button>}
    </nav>
    {battlefield === 'supremacy' ? <SupremacyMap canEdit={canEdit} /> :
      battlefield === 'black-gold' ? <BlackGoldBattlefield canEdit={canEdit} locale={locale} /> :
      <GameMap key={publicViewer ? 'public' : battlefield} hiveMode={battlefield === 'hive'} canEdit={canEdit} currentMember={currentMember} publicViewer={publicViewer} />}
  </div>
}
