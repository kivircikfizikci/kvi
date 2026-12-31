import { liveQuery } from 'dexie'
import { Crosshair, Download, LocateFixed, Shield, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Button, Confirm, Input, NativeSelect } from '../../components/ui'
import { db } from '../../db'
import type { SupremacyMode, SupremacyPlan } from '../../types'
import { formatPower } from '../../utils/format'
import { CAPITAL, TILE_HEIGHT, TILE_WIDTH, unproject, type Camera, type MapPoint } from './mapGeometry'
import { renderBattleMap } from './mapRenderer'
import { watchMapBuildingAssets } from './mapBuildingAssets'
import { ACTIVE_MAP_SEASON, mergeSeasonBoundaries } from './mapSeasons'
import { territoryAllianceColor } from './territoryEconomy'
import { alliance, defenseSide, defenseZone, eligibleDefenders, generateDefense, moveDefender } from './supremacy'
import { useMapPinch, zoomMapBetween } from './useMapPinch'
import './supremacy.css'

const limits = {
  tileX: TILE_WIDTH, tileY: -TILE_HEIGHT,
  clampCenter: (v: number) => Math.max(0, Math.min(999, v)),
  clampZoom: (v: number) => Math.max(.008, Math.min(1, v)),
}
const modes = { alliance: 'Alliance clusters', power: 'State CP' }

async function loadDefense() {
  const [snapshot, plans, map] = await Promise.all([
    db.stateSnapshots.orderBy('capturedAt').reverse().filter(s => s.playerRanking.length > 0).first(),
    db.supremacyPlans.toArray(),
    db.territoryBoundaryPlans.get('primary'),
  ])
  const boundaries = mergeSeasonBoundaries(ACTIVE_MAP_SEASON, map?.boundaries).map(b => ({ ...b, owner: undefined }))
  const eligible = snapshot ? eligibleDefenders(snapshot) : []
  const tags = new Map(snapshot?.playerRanking.map(p => [p.uid, alliance(p)]))
  return { snapshot, eligible, boundaries, plans: plans.map(plan => ({
    ...plan, towers: plan.towers.flatMap(t => {
      const tag = tags.get(t.id) ?? t.tag?.trim()
      return tag ? [{ ...t, tag, color: territoryAllianceColor(tag.toLowerCase()) }] : []
    }),
  })) }
}

function fitDefense(towers: SupremacyPlan['towers'], width: number, height: number): Camera {
  const radius = Math.max(12, ...towers.map(t => Math.max(Math.abs(t.x - CAPITAL.x), Math.abs(t.y - CAPITAL.y)) + 2))
  return { x: CAPITAL.x, y: CAPITAL.y, zoom: limits.clampZoom(Math.min(width / (2 * radius * TILE_WIDTH), height / (2 * radius * TILE_HEIGHT))) }
}

export function SupremacyMap({ canEdit }: { canEdit: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; camera: Camera; id?: string } | null>(null)
  const [preview, setPreview] = useState<SupremacyPlan>()
  const [moving, setMoving] = useState(false)
  const [side, setSide] = useState('')
  const [data, setData] = useState<Awaited<ReturnType<typeof loadDefense>>>()
  const [mode, setMode] = useState<SupremacyMode>('alliance')
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState<Camera>({ x: CAPITAL.x, y: CAPITAL.y, zoom: .2 })
  const pinch = useMapPinch(setCamera, size, limits)
  const plan = data?.plans.find(p => p.id === mode)
  const towers = useMemo(() => plan?.towers ?? [], [plan])
  const tags = [...new Set(towers.map(t => t.tag).filter(Boolean))].sort()
  const filtered = towers.filter(t => (!side || defenseSide(t) === side) && (!tag || tag === t.tag) && (t.name + ' ' + t.tag).toLowerCase().includes(query.trim().toLowerCase()))
  const focus = (tower: SupremacyPlan['towers'][number]) => {
    setSelected(tower.id)
    setCamera({ x: tower.x, y: tower.y, zoom: Math.max(camera.zoom, .4) })
  }

  useEffect(() => {
    const subscription = liveQuery(loadDefense).subscribe({
      next: setData, error: () => setError('Defense plan could not be loaded.'),
    })
    return () => subscription.unsubscribe()
  }, [])
  useEffect(() => watchMapBuildingAssets(() => setRevision(v => v + 1)), [])
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(wrap.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (size.width && size.height) setCamera(fitDefense(towers, size.width, size.height))
  }, [mode, plan?.capturedAt, size])
  useEffect(() => {
    const node = canvas.current!
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      setCamera(c => zoomMapBetween(c, point, point, event.deltaY > 0 ? .82 : 1.22, size, limits))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [size])

  function draw(node: HTMLCanvasElement, exporting: boolean) {
    const width = exporting ? 3000 : size.width
    const height = exporting ? 2200 : size.height
    const ratio = exporting ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    node.width = width * ratio
    node.height = height * ratio
    const ctx = node.getContext('2d')!
    ctx.scale(ratio, ratio)
    renderBattleMap(ctx, width, height, exporting ? fitDefense(towers, width, height) : camera,
      (exporting ? towers : preview?.towers ?? towers).map(t => ({ ...t, name: '[' + t.tag + '] ' + t.name, totalPower: t.power })), {
        defense: defenseZone, selectedId: exporting ? undefined : selected,
        territories: ACTIVE_MAP_SEASON.territories, structures: ACTIVE_MAP_SEASON.structures,
        fixedBuildingAssets: ACTIVE_MAP_SEASON.fixedBuildingAssets, territoryBoundaries: data?.boundaries,
        exportMode: exporting, exportTextScale: 1,
      })
  }
  useEffect(() => {
    if (size.width && size.height) draw(canvas.current!, false)
  }, [camera, data, selected, size, revision, towers, preview])

  async function save(next: SupremacyPlan) {
    if (!canEdit) return
    try {
      await db.supremacyPlans.put(next)
      setError('')
      window.dispatchEvent(new Event('planner-local-change'))
    } catch {
      setError('Defense plan could not be saved.')
    }
  }

  function pointerPoint(e: PointerEvent<HTMLCanvasElement>): MapPoint {
    const rect = e.currentTarget.getBoundingClientRect()
    return unproject(e.clientX - rect.left, e.clientY - rect.top, camera, size.width, size.height)
  }

  function destination(e: PointerEvent<HTMLCanvasElement>, id: string) {
    if (!plan || !canEdit || !moving) return
    const point = pointerPoint(e)
    return moveDefender(plan, id, { x: Math.round(point.x), y: Math.round(point.y) })
  }

  async function generate() {
    if (!canEdit || !data?.snapshot) return
    try {
      const next = generateDefense(data.snapshot, mode)
      if (!next.towers.length) { setError('No ranked players with CP.'); return }
      await save(next)
      setSelected('')
      setSide('')
      setTag('')
      setQuery('')
      setCamera(fitDefense(next.towers, size.width, size.height))
    } catch {
      setError('Defense plan could not be saved.')
    }
  }

  return <main className="battle-shell supremacy">
    <aside className="map-sidebar">
      <header><small>State of Supremacy</small><h2>Capital defense</h2>
        <span>Saturday · 12:00 – 16:00</span>
      </header>
      <section className="defense-controls">
        <div className="defense-modes">{(['alliance', 'power'] as const).map(key =>
          <Button key={key} variant={key === mode ? 'default' : 'secondary'} aria-pressed={key === mode}
            onClick={() => { setMode(key); setSelected(''); setTag(''); setQuery(''); setSide(''); setMoving(false); setError('') }}>{modes[key]}</Button>)}</div>
        <p>{mode === 'alliance' ? 'Allies deploy together around the Capital.' : 'Highest CP deploys closest to the Capital.'}</p>
        {data?.snapshot ? <div className="defense-source">
          <strong>State CP</strong> · {data.eligible.length} · {new Date(data.snapshot.capturedAt).toLocaleString()}
        </div> : <p>{data ? 'No State player ranking yet.' : 'Loading State rankings'}</p>}
        {canEdit && <Button disabled={!data?.eligible.length} onClick={() => plan ? setConfirm(true) : void generate()}>
          <Shield />{plan ? 'Regenerate defense' : 'Generate defense'}</Button>}
        {canEdit && plan && <Button variant={moving ? 'default' : 'secondary'} aria-pressed={moving}
          onClick={() => { setMoving(!moving); setError('') }}>Move towers</Button>}
        {moving && <p>Drag to move. Drop onto another tower to swap.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="defense-zone-key"><i />No tower placement</div>
        <div className="defense-zone-key"><i style={{ background: '#38b88a80', borderColor: '#73efb7' }} />Teleport lanes</div>
        <details><summary>Event rules</summary>
          <p>Saturday 00:20 · Invaders can teleport to the defending State.</p>
          <p>12:00 · Capital and four turrets unlock. Enemy turrets fire on the Capital at decreasing intervals.</p>
          <p>Alliances share occupation progress by State. Hold the Capital for 80 minutes to win. After 3 hours, the higher progress wins.</p>
          <p>24:00 · Cross-State scoring ends. Outside Lost Lands, attacks with a watchtower level gap of 3 or more earn no points.</p>
        </details>
      </section>
      {plan ? <section className="tower-list">
        <h3>Defenders <span>{filtered.length}/{towers.length}</span></h3>
        <small>{new Date(plan.capturedAt).toLocaleString()}</small>
        {mode === 'alliance' && <div className="defense-modes">
          {['Top', 'Bottom', 'Right', 'Left'].map(key => <Button key={key} aria-pressed={side === key}
            variant={side === key ? 'default' : 'secondary'} onClick={() => setSide(side === key ? '' : key)}>
            <span>{key}</span> {towers.filter(t => defenseSide(t) === key).length}
          </Button>)}
        </div>}
        <Input placeholder="Search players" value={query} onChange={e => setQuery(e.target.value)} />
        <NativeSelect aria-label="Alliance" value={tag} onChange={e => setTag(e.target.value)}>
          <option value="">All alliances</option>
          {tags.map(key => <option key={key} value={key}>[{key}]</option>)}
        </NativeSelect>
        {filtered.map(t => <button key={t.id} className={selected === t.id ? 'active' : ''} onClick={() => focus(t)}>
          <i style={{ background: t.color }} /><span><strong translate="no">{t.tag && '[' + t.tag + '] '}{t.name}</strong>
          <small>#{t.rank} · {formatPower(t.power)} CP · X:{t.x} Y:{t.y}</small></span><LocateFixed />
        </button>)}
      </section> : <p className="map-empty">No defense plan for this mode.</p>}
    </aside>
    <section className="map-stage">
      <div className="map-toolbar">
        <div>
          <Button variant="secondary" aria-label="Zoom in" onClick={() => setCamera(c => ({ ...c, zoom: limits.clampZoom(c.zoom * 1.25) }))}><ZoomIn /></Button>
          <Button variant="secondary" aria-label="Zoom out" onClick={() => setCamera(c => ({ ...c, zoom: limits.clampZoom(c.zoom / 1.25) }))}><ZoomOut /></Button>
          <Button variant="secondary" onClick={() => setCamera(fitDefense(towers, size.width, size.height))}><Crosshair />Fit map</Button>
        </div>
        <span>{ACTIVE_MAP_SEASON.label} · {modes[mode]}</span>
        <Button disabled={!plan} onClick={() => {
          const image = document.createElement('canvas')
          draw(image, true)
          const link = document.createElement('a')
          link.download = 'kvi-supremacy-' + mode + '.png'
          link.href = image.toDataURL()
          link.click()
        }}><Download />Export PNG</Button>
      </div>
      <div className="map-canvas-wrap" ref={wrap}>
        <canvas ref={canvas} aria-label="Capital defense" style={{ width: size.width, height: size.height }}
          onPointerDown={e => {
            if (e.button !== 0 && e.button !== 1) return
            e.currentTarget.setPointerCapture(e.pointerId)
            if (pinch.start(e)) { drag.current = null; setPreview(undefined); return }
            const point = pointerPoint(e)
            const hit = towers.find(t => Math.abs(t.x - point.x) < 1.5 && Math.abs(t.y - point.y) < 1.5)
            const id = canEdit && moving && e.button === 0 ? hit?.id : undefined
            drag.current = { x: e.clientX, y: e.clientY, camera, id }
            if (id) setSelected(id)
          }}
          onPointerMove={e => {
            if (pinch.move(e) || !drag.current) return
            const start = drag.current
            const dx = e.clientX - start.x, dy = e.clientY - start.y
            if (Math.hypot(dx, dy) < 4) return
            if (start.id) {
              const next = destination(e, start.id)
              setPreview(next)
              setError(next ? '' : 'Tower cannot be placed here.')
              return
            }
            setCamera({ ...start.camera,
              x: limits.clampCenter(start.camera.x - dx / (TILE_WIDTH * start.camera.zoom)),
              y: limits.clampCenter(start.camera.y + dy / (TILE_HEIGHT * start.camera.zoom)) })
          }}
          onPointerCancel={e => { pinch.end(e); drag.current = null; setPreview(undefined) }}
          onPointerUp={e => {
            const start = drag.current
            drag.current = null
            setPreview(undefined)
            if (pinch.end(e) || !start) return
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 4) {
              if (start.id) {
                const next = destination(e, start.id)
                if (next && next !== plan) void save(next)
                else if (next) setError('')
                else setError('Tower cannot be placed here.')
              }
              return
            }
            const point = pointerPoint(e)
            const hit = towers.find(t => Math.abs(t.x - point.x) < 1.5 && Math.abs(t.y - point.y) < 1.5)
            if (hit) focus(hit)
          }} />
      </div>
    </section>
    <Confirm open={confirm} onOpenChange={setConfirm} title="Regenerate defense?"
      description="Replace this layout with the latest State CP ranking." onConfirm={() => void generate()} />
  </main>
}
