import { describe, expect, it } from 'vitest'
import { ACTIVE_MAP_SEASON, MAP_SEASONS, mapSeason, mergeSeasonBoundaries } from './mapSeasons'

describe('Game Map seasons', () => {
  it('stores Season 1 territory metadata, images and immutable boundary geometry', () => {
    expect(ACTIVE_MAP_SEASON.id).toBe('season-1')
    expect(ACTIVE_MAP_SEASON.territories).toHaveLength(86)
    expect(ACTIVE_MAP_SEASON.boundaries).toHaveLength(86)
    expect(new Set(ACTIVE_MAP_SEASON.territories.map(territory => territory.id))).toEqual(
      new Set(ACTIVE_MAP_SEASON.boundaries.map(boundary => boundary.territoryId)),
    )
    expect(ACTIVE_MAP_SEASON.territories.every(territory => territory.name && territory.assetKey)).toBe(true)
    expect(ACTIVE_MAP_SEASON.boundaries.every(boundary => boundary.runs?.length)).toBe(true)
  })

  it('falls back to the active season and overlays live ownership', () => {
    const territory = ACTIVE_MAP_SEASON.territories[0]
    const merged = mergeSeasonBoundaries(ACTIVE_MAP_SEASON, [{
      territoryId: territory.id,
      runs: [{ y: territory.y, x1: territory.x, x2: territory.x }],
      cellSize: 1,
      cellAnchor: 'center',
      owner: { name: 'FatalOutcomes', tag: 'F4FO', color: '#f97316' },
      updatedAt: '2026-12-13',
    }])
    const selected = merged.find(boundary => boundary.territoryId === territory.id)
    expect(mapSeason('missing')).toBe(ACTIVE_MAP_SEASON)
    expect(MAP_SEASONS.filter(season => season.active)).toHaveLength(1)
    expect(selected?.owner?.tag).toBe('F4FO')
    expect(selected?.runs).toEqual([{ y: territory.y, x1: territory.x, x2: territory.x }])
  })
})
