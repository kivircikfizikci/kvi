import { describe, expect, it } from 'vitest'
import { territoryAssetKey, territoryDisplayName } from './mapBuildingAssets'

describe('map building assets', () => {
  it('maps fixed territory levels to their matching building art', () => {
    expect(territoryAssetKey({ id: 'v', name: 'Village#716', level: 1, x: 1, y: 1 })).toBe('village')
    expect(territoryAssetKey({ id: 'm', name: 'Military Base#716', level: 5, x: 1, y: 1 })).toBe('military-base')
  })

  it('keeps the three level-six city arts distinct', () => {
    expect(territoryAssetKey({ id: 't', name: 'Tower City#716', level: 6, x: 1, y: 1 })).toBe('tower-city')
    expect(territoryAssetKey({ id: 'f', name: 'Free City#716', level: 6, x: 1, y: 1 })).toBe('free-city')
    expect(territoryAssetKey({ id: 'h', name: 'Harbour City#716', level: 6, x: 1, y: 1 })).toBe('harbour-city')
  })

  it('removes only the fixed state suffix from map labels', () => {
    expect(territoryDisplayName({ id: 'v', name: 'Village#716', level: 1, x: 1, y: 1 })).toBe('Village')
  })
})
