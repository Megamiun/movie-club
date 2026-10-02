const POSTER_CARD_WIDTH = 120

/** How many fixed-width poster cards fit per row at the given container width, then spreads the month's cards
 * evenly across however many rows that takes -- e.g. 7 cards at a 5-per-row width becomes 4+3 instead of a
 * naturally-wrapped 5+2, and a count that already fits in one row is never broken up at all. Returns `null` while
 * the container hasn't been measured yet, so the caller can fall back to plain CSS wrapping for that first paint
 * instead of flashing a single column. `gap` must match whatever the caller actually renders or the column count
 * and the real per-row width fall out of sync. Shared by `CalendarPage` and `PublicCalendarPage` -- both render
 * the identical 120px poster grid, just from a different data source (authenticated vs. public). */
export function balancedColumns(count: number, containerWidth: number, gap: number): number | null {
  if (count === 0 || containerWidth <= 0) return null
  const maxPerRow = Math.max(1, Math.floor((containerWidth + gap) / (POSTER_CARD_WIDTH + gap)))
  if (count <= maxPerRow) return count
  const rows = Math.ceil(count / maxPerRow)
  return Math.ceil(count / rows)
}

/** Splits a month's cards into `perRow`-sized rows for independent rendering -- each row is its own flex container
 * rather than all cards sharing one CSS grid template, specifically so a short trailing row (the last row of a
 * month that doesn't divide evenly by `perRow`) can be centered on its own instead of being placed into the same
 * left-to-right column tracks as the full rows above it, which just left it looking left-stuck with blank grid
 * cells to its right. */
export function chunkRows<T>(items: readonly T[], perRow: number): T[][] {
  if (perRow <= 0) return [items.slice()]
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow))
  return rows
}
