const POSTER_CARD_WIDTH = 120

/** How many fixed-width poster cards fit per row, then spreads the count evenly across however many rows that
 * takes -- e.g. 7 cards at a 5-per-row width becomes 4+3, not a lopsided 5+2. Returns `null` while the container
 * hasn't been measured yet, so the caller can fall back to plain CSS wrapping for that first paint. `gap` must
 * match what the caller actually renders. Shared by `CalendarPage` and `PublicCalendarPage`. */
export function balancedColumns(count: number, containerWidth: number, gap: number): number | null {
  if (count === 0 || containerWidth <= 0) return null
  const maxPerRow = Math.max(1, Math.floor((containerWidth + gap) / (POSTER_CARD_WIDTH + gap)))
  if (count <= maxPerRow) return count
  const rows = Math.ceil(count / maxPerRow)
  return Math.ceil(count / rows)
}

/** Splits items into `perRow`-sized rows, each its own flex container, so a short trailing row can center itself
 * instead of sitting left-stuck in a shared grid's column tracks. */
export function chunkRows<T>(items: readonly T[], perRow: number): T[][] {
  if (perRow <= 0) return [items.slice()]
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow))
  return rows
}
