import { describe, expect, it } from 'vitest'
import { ACTIVE_MAP_SEASON, MAP_SEASONS, SEASON_2_MERCHANT_GUILDS, mapSeason, mergeSeasonBoundaries } from './mapSeasons'

describe('Game Map seasons', () => {
  it('stores Season 1 territory metadata, images and immutable boundary geometry', () => {
    const season1 = MAP_SEASONS.find(season => season.id === 'season-1')!
    expect(season1.territories).toHaveLength(86)
    expect(season1.boundaries).toHaveLength(86)
    expect(new Set(season1.territories.map(territory => territory.id))).toEqual(
      new Set(season1.boundaries.map(boundary => boundary.territoryId)),
    )
    expect(season1.territories.every(territory => territory.name && territory.assetKey)).toBe(true)
    expect(season1.boundaries.every(boundary => boundary.runs?.length)).toBe(true)
    expect(season1.ownership).toBe('none')
  })

  it('uses Season 2 names and artwork without changing the measured territory geometry', () => {
    const season1 = MAP_SEASONS.find(season => season.id === 'season-1')!
    expect(ACTIVE_MAP_SEASON.id).toBe('season-2')
    expect(ACTIVE_MAP_SEASON.ownership).toBe('live')
    expect(ACTIVE_MAP_SEASON.territories).toHaveLength(86)
    expect(ACTIVE_MAP_SEASON.boundaries).toEqual(season1.boundaries)
    expect(ACTIVE_MAP_SEASON.territories).toEqual(expect.arrayContaining([
      expect.objectContaining({ level: 1, name: 'Oasis Town#716', assetKey: 'season2-oasis-town' }),
      expect.objectContaining({ level: 5, name: 'Eagle Altar#716', assetKey: 'season2-eagle-altar' }),
      expect.objectContaining({ x: 557, y: 402, name: 'Temple of Anubis#716', assetKey: 'season2-temple-anubis' }),
      expect.objectContaining({ x: 576, y: 568, name: 'Sphinx Hall#716', assetKey: 'season2-sphinx-hall' }),
      expect.objectContaining({ x: 419, y: 483, name: 'Temple of Ra#716', assetKey: 'season2-temple-ra' }),
    ]))
  })

  it('stores 16 by 16 Merchant Guild trade zones with permanent 5 by 5 building obstacles', () => {
    expect(SEASON_2_MERCHANT_GUILDS).toHaveLength(14)
    expect(SEASON_2_MERCHANT_GUILDS.filter(guild => guild.level === 1)).toHaveLength(7)
    expect(SEASON_2_MERCHANT_GUILDS.filter(guild => guild.level === 2)).toHaveLength(4)
    expect(SEASON_2_MERCHANT_GUILDS.filter(guild => guild.level === 3)).toHaveLength(3)
    expect(SEASON_2_MERCHANT_GUILDS).toContainEqual(expect.objectContaining({ x: 535, y: 748, size: 5, tradeAreaSize: 16, blocksTeleport: true }))
    expect(SEASON_2_MERCHANT_GUILDS.every(guild => guild.assetKey === 'season2-merchant-guild')).toBe(true)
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

  it('keeps archived Season 1 regions but removes live alliance ownership', () => {
    const season1 = mapSeason('season-1')
    const territory = season1.territories[0]
    const merged = mergeSeasonBoundaries(season1, [{
      territoryId: territory.id,
      runs: [{ y: territory.y, x1: territory.x, x2: territory.x }],
      cellSize: 1,
      cellAnchor: 'center',
      owner: { name: 'FatalOutcomes', tag: 'F4FO', color: '#f97316' },
      updatedAt: '2026-12-13',
    }])

    expect(merged.find(boundary => boundary.territoryId === territory.id)?.owner).toBeUndefined()
    expect(merged.find(boundary => boundary.territoryId === territory.id)?.runs).toEqual([
      { y: territory.y, x1: territory.x, x2: territory.x },
    ])
  })
})
