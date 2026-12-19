import type { TerritoryBoundary } from '../../types'
import { TERRITORIES, type TerritoryPoint } from './mapGeometry'
import { territoryAssetKey, type MapBuildingAssetKey } from './mapBuildingAssets'
import season1BoundaryData from './season1BoundaryData.json'

export interface MapSeasonTerritory extends TerritoryPoint {
  assetKey: MapBuildingAssetKey
}

export interface MapSeasonStructure {
  id: string
  name: string
  level: 1 | 2 | 3
  x: number
  y: number
  size: 5
  tradeAreaSize: 16
  assetKey: MapBuildingAssetKey
  blocksTeleport: true
}

export interface MapSeason {
  id: string
  label: string
  active: boolean
  /** Archived maps can keep their measured regions without showing live alliance control. */
  ownership: 'none' | 'live'
  territories: MapSeasonTerritory[]
  boundaries: TerritoryBoundary[]
  structures: MapSeasonStructure[]
  fixedBuildingAssets?: { capital?: MapBuildingAssetKey }
}

type EncodedBoundary = { id: string; runs: number[][] }

const season1Boundaries = (season1BoundaryData as EncodedBoundary[]).map(({ id, runs }) => ({
  territoryId: id,
  runs: runs.map(([y, x1, x2]) => ({ y, x1, x2 })),
  cellSize: 1,
  cellAnchor: 'center' as const,
  updatedAt: '2026-12-13T17:43:23.547Z',
}))

const season1Territories: MapSeasonTerritory[] = TERRITORIES.map(territory => ({
  ...territory,
  assetKey: territoryAssetKey(territory),
}))

const season2LevelNames: Record<number, string> = {
  1: 'Oasis Town#716',
  2: 'Statue Village#716',
  3: 'Obsidian Outpost#716',
  4: 'Sand Fortress#716',
  5: 'Eagle Altar#716',
}

const season2LevelAssets: Record<number, MapBuildingAssetKey> = {
  1: 'season2-oasis-town',
  2: 'season2-statue-village',
  3: 'season2-obsidian-outpost',
  4: 'season2-sand-fortress',
  5: 'season2-eagle-altar',
}

const season2Cities = new Map<string, { name: string; assetKey: MapBuildingAssetKey }>([
  ['557,402', { name: 'Temple of Anubis#716', assetKey: 'season2-temple-anubis' }],
  ['576,568', { name: 'Sphinx Hall#716', assetKey: 'season2-sphinx-hall' }],
  ['419,483', { name: 'Temple of Ra#716', assetKey: 'season2-temple-ra' }],
])

const season2Territories: MapSeasonTerritory[] = TERRITORIES.map(territory => {
  const city = season2Cities.get(`${territory.x},${territory.y}`)
  return {
    ...territory,
    name: city?.name ?? season2LevelNames[territory.level],
    assetKey: city?.assetKey ?? season2LevelAssets[territory.level],
  }
})

const merchantGuilds = (level: 1 | 2 | 3, points: Array<[number, number]>): MapSeasonStructure[] =>
  points.map(([x, y], index) => ({
    id: `season2-merchant-${level}-${index + 1}`,
    name: 'Merchant Guild#716',
    level,
    x,
    y,
    size: 5,
    tradeAreaSize: 16,
    assetKey: 'season2-merchant-guild',
    blocksTeleport: true,
  }))

export const SEASON_2_MERCHANT_GUILDS: MapSeasonStructure[] = [
  ...merchantGuilds(1, [[535, 748], [284, 595], [215, 480], [455, 248], [577, 238], [766, 351], [723, 615]]),
  ...merchantGuilds(2, [[669, 735], [429, 643], [308, 314], [762, 515]]),
  ...merchantGuilds(3, [[575, 642], [375, 434], [633, 360]]),
]

export const MAP_SEASONS: MapSeason[] = [
  {
    id: 'season-1',
    label: 'Season 1',
    active: false,
    ownership: 'none',
    territories: season1Territories,
    boundaries: season1Boundaries,
    structures: [],
  },
  {
    id: 'season-2',
    label: 'Season 2',
    active: true,
    ownership: 'live',
    territories: season2Territories,
    boundaries: season1Boundaries,
    structures: SEASON_2_MERCHANT_GUILDS,
    fixedBuildingAssets: { capital: 'season2-capital' },
  },
]

export const ACTIVE_MAP_SEASON = MAP_SEASONS.find(season => season.active) ?? MAP_SEASONS[0]

export function mapSeason(id: string) {
  return MAP_SEASONS.find(season => season.id === id) ?? ACTIVE_MAP_SEASON
}

/** Season geometry is public; signed-in admin edits and ownership stay live. */
export function mergeSeasonBoundaries(season: MapSeason, saved: TerritoryBoundary[] = []) {
  const savedById = new Map(saved.map(boundary => [boundary.territoryId, boundary]))
  return season.boundaries.map(template => {
    const current = savedById.get(template.territoryId)
    const geometry = current && (current.runs?.length || current.cells?.length || current.points?.length)
      ? current : template
    return {
      territoryId: template.territoryId,
      points: geometry.points,
      cells: geometry.cells,
      runs: geometry.runs,
      cellSize: geometry.cellSize ?? template.cellSize,
      cellAnchor: geometry.cellAnchor ?? template.cellAnchor,
      owner: season.ownership === 'live' ? current?.owner : undefined,
      updatedAt: current?.updatedAt ?? template.updatedAt,
    } satisfies TerritoryBoundary
  })
}
