import { describe, expect, it } from 'vitest'
import { CAPITAL, validateTowerPosition } from './mapGeometry'
import { ACTIVE_MAP_SEASON } from './mapSeasons'
import { defenseSide, defenseZone, generateDefense, moveDefender } from './supremacy'

const snapshot = {
  id: 'test', capturedAt: '2026-12-31', allianceRanking: [],
  playerRanking: Array.from({ length: 150 }, (_, i) => ({
    uid: String(i), rank: i + 1, name: String(i), power: 200 - i, level: 30,
    allianceTag: 'A' + i % 10, allianceName: '',
  })),
}
const distance = (p: { x: number; y: number }) => (p.x - CAPITAL.x) ** 2 + (p.y - CAPITAL.y) ** 2
describe('Capital defense', () => {
  it.each(['alliance', 'power'] as const)('places all 150 defenders legally in %s mode', mode => {
    const { towers } = generateDefense(snapshot, mode)
    expect(new Set(towers.map(t => t.id)).size).toBe(150)
    for (const t of towers) {
      expect(validateTowerPosition(t.x, t.y, towers, t.id, ACTIVE_MAP_SEASON.structures)).toBeNull()
      expect(t.x + 1 < defenseZone.minX || t.x - 1 > defenseZone.maxX ||
        t.y + 1 < defenseZone.minY || t.y - 1 > defenseZone.maxY).toBe(true)
    }
    if (mode === 'power') {
      for (const [i, t] of towers.entries()) {
        expect(t.rank).toBe(i + 1)
        if (i) expect(distance(t)).toBeGreaterThanOrEqual(distance(towers[i - 1]))
      }
    } else {
      expect(new Set(towers.map(defenseSide)).size).toBe(4)
      for (const tag of new Set(towers.map(t => t.tag))) {
        expect(new Set(towers.filter(t => t.tag === tag).map(defenseSide)).size).toBe(1)
      }
      const first = towers.filter(t => t.tag === 'A')
      expect(first.slice(1).every((t, i) => first.slice(0, i + 1).some(p => Math.hypot(p.x - t.x, p.y - t.y) === 3))).toBe(true)
    }
  })
  it('excludes unaffiliated players and validates free moves and swaps', () => {
    const input = { ...snapshot, playerRanking: [{ ...snapshot.playerRanking[0], allianceTag: ' ' }, ...snapshot.playerRanking.slice(1)] }
    for (const mode of ['power', 'alliance'] as const) {
      const plan = generateDefense(input, mode)
      expect(plan.towers).toHaveLength(149)
      const [a, b] = plan.towers
      expect(moveDefender(plan, a.id, CAPITAL)).toBeUndefined()
      expect(moveDefender(plan, a.id, { x: 488, y: 500 })).toBeUndefined()
      const single = { ...plan, towers: [{ ...a, x: 450, y: 450 }] }
      expect(moveDefender(single, a.id, { x: 487, y: 500 })).toBeUndefined()
      expect(moveDefender(plan, a.id, { x: 450, y: 450 })?.towers[0]).toMatchObject({ x: 450, y: 450 })
      expect(moveDefender(plan, a.id, b)?.towers[1]).toMatchObject({ x: a.x, y: a.y })
    }
  })
})
