const DAY_MS = 24 * 60 * 60 * 1000

export function historyFromLastDays<T extends { capturedAt: string }>(points: T[], days: number): T[] {
  const dated = points
    .map((point) => ({ point, time: Date.parse(point.capturedAt) }))
    .filter((entry) => Number.isFinite(entry.time))
    .sort((a, b) => a.time - b.time)
  const latest = dated.at(-1)?.time
  if (latest === undefined) return []
  const cutoff = latest - days * DAY_MS
  return dated.filter((entry) => entry.time >= cutoff).map((entry) => entry.point)
}
