import type { TerritoryPoint } from './mapGeometry'

export type MapBuildingAssetKey =
  | 'capital' | 'armory' | 'turret'
  | 'village' | 'town' | 'chemical-plant' | 'energy-center' | 'military-base'
  | 'tower-city' | 'free-city' | 'harbour-city'

const assetPaths: Record<MapBuildingAssetKey, string> = {
  capital: 'capital.png',
  armory: 'armory.png',
  turret: 'turret.png',
  village: 'village.png',
  town: 'town.png',
  'chemical-plant': 'chemical-plant.png',
  'energy-center': 'energy-center.png',
  'military-base': 'military-base.png',
  'tower-city': 'tower-city.png',
  'free-city': 'free-city.png',
  'harbour-city': 'harbour-city.png',
}

const images = new Map<MapBuildingAssetKey, HTMLImageElement>()
const listeners = new Set<() => void>()
let started = false

function notify() {
  for (const listener of listeners) listener()
}

function startLoading() {
  if (started || typeof Image === 'undefined') return
  started = true
  for (const [key, filename] of Object.entries(assetPaths) as [MapBuildingAssetKey, string][]) {
    const image = new Image()
    image.decoding = 'async'
    image.addEventListener('load', notify)
    image.addEventListener('error', notify)
    image.src = `assets/game-map/${filename}`
    images.set(key, image)
  }
}

export function watchMapBuildingAssets(listener: () => void) {
  listeners.add(listener)
  startLoading()
  return () => { listeners.delete(listener) }
}

export function mapBuildingImage(key: MapBuildingAssetKey) {
  const image = images.get(key)
  return image?.complete && image.naturalWidth > 0 ? image : undefined
}

export function territoryAssetKey(territory: TerritoryPoint & { assetKey?: MapBuildingAssetKey }): MapBuildingAssetKey {
  if (territory.assetKey) return territory.assetKey
  if (territory.level === 1) return 'village'
  if (territory.level === 2) return 'town'
  if (territory.level === 3) return 'chemical-plant'
  if (territory.level === 4) return 'energy-center'
  if (territory.level === 5) return 'military-base'
  if (territory.name.startsWith('Free City')) return 'free-city'
  if (territory.name.startsWith('Harbour City')) return 'harbour-city'
  return 'tower-city'
}

export function territoryDisplayName(territory: TerritoryPoint) {
  return territory.name.replace(/#\d+$/, '')
}
