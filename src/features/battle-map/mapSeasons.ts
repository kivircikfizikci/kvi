import type { TerritoryBoundary } from '../../types'
import { TERRITORIES, type TerritoryPoint } from './mapGeometry'
import { territoryAssetKey, type MapBuildingAssetKey } from './mapBuildingAssets'
import season1BoundaryData from './season1BoundaryData.json'

export interface MapSeasonTerritory extends TerritoryPoint {
  assetKey: MapBuildingAssetKey
}

export interface MapSeason {
  id: string
  label: string
  active: boolean
  territories: MapSeasonTerritory[]
  boundaries: TerritoryBoundary[]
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

export const MAP_SEASONS: MapSeason[] = [{
  id: 'season-1',
  label: 'Season 1',
  active: true,
  territories: season1Territories,
  boundaries: season1Boundaries,
}]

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
      owner: current?.owner,
      updatedAt: current?.updatedAt ?? template.updatedAt,
    } satisfies TerritoryBoundary
  })
}
