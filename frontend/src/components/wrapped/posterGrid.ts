/** Stage units (see `u`), shared by the slide and its share image. */
export const STREAK = { width: 86, height: 36, gap: 1.4, maxPosterWidth: 16 }

/** Splits a streak into even rows, choosing the number of rows that gives the largest posters. */
export function streakRows<T>(items: T[]): { rows: T[][]; posterWidth: number; height: number } {
  let rowCount = 1
  let posterWidth = 0
  for (let count = 1; count <= items.length; count++) {
    const columns = Math.ceil(items.length / count)
    const width = Math.min(
      STREAK.maxPosterWidth,
      (STREAK.width - STREAK.gap * (columns - 1)) / columns,
      (STREAK.height - STREAK.gap * (count - 1)) / count / 1.5,
    )
    if (width > posterWidth) {
      rowCount = count
      posterWidth = width
    }
  }
  return {
    rows: evenRows(items, rowCount),
    posterWidth,
    height: rowCount * posterWidth * 1.5 + (rowCount - 1) * STREAK.gap,
  }
}

/** Longer rows come first. */
function evenRows<T>(items: T[], rowCount: number): T[][] {
  const rows: T[][] = []
  let next = 0
  for (let row = 0; row < rowCount; row++) {
    const size = Math.ceil((items.length - next) / (rowCount - row))
    rows.push(items.slice(next, next + size))
    next += size
  }
  return rows
}
