import { describe, expect, it } from 'vitest'
import { historyFromLastDays } from './historyRange'

describe('historyFromLastDays', () => {
  it('keeps the latest fourteen-day window including its boundary', () => {
    const points = [
      { capturedAt: '2026-11-24T12:00:00Z', power: 1 },
      { capturedAt: '2026-11-25T12:00:00Z', power: 2 },
      { capturedAt: '2026-12-01T12:00:00Z', power: 3 },
      { capturedAt: '2026-12-09T12:00:00Z', power: 4 },
    ]
    expect(historyFromLastDays(points, 14).map((point) => point.power)).toEqual([2, 3, 4])
  })

  it('uses the latest capture as the window end and returns chronological points', () => {
    const points = [
      { capturedAt: '2026-10-20T00:00:00Z', power: 3 },
      { capturedAt: '2026-10-10T00:00:00Z', power: 1 },
      { capturedAt: '2026-10-19T00:00:00Z', power: 2 },
    ]
    expect(historyFromLastDays(points, 14).map((point) => point.power)).toEqual([1, 2, 3])
  })
})
