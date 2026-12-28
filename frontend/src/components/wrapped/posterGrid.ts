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

/** Font size of the year above the movie wall, in stage units. */
export const WALL_YEAR = 11
/** How tall the display font's digits are, for a font size of 1. */
const DIGIT_HEIGHT = 0.875

/** The least height for the year above the movie wall, which is centred in it: twice as tall as its digits. */
export const wallHeader = (yearSize: number) => yearSize * DIGIT_HEIGHT * 2

/** How much of its height a poster may lose, at the top and bottom together, for larger posters to fit. */
const HEIGHT_CROP = 0.08
/** How much of its width a poster may lose, at both sides together, to grow into space that is left over. */
const WIDTH_CROP = 0.08
/** With fewer posters than this, 7 by 7, they are large enough without cutting any. */
const MIN_TO_CROP = 49

/** Splits posters into rows that each span the full width, without gaps, with the largest posters that fit a space
 * [space] times as tall as it is wide. Heights are in that same unit. A row with one poster fewer is slightly taller. */
export function wallRows<T>(items: T[], space: number): { rows: { items: T[]; height: number }[]; height: number } {
  const naturalHeight = (rows: T[][]) => rows.reduce((sum, row) => sum + 1.5 / row.length, 0)
  const canCrop = items.length >= MIN_TO_CROP
  const leastHeight = canCrop ? 1 - HEIGHT_CROP : 1
  const leastWidth = canCrop ? 1 - WIDTH_CROP : 1
  let rows = evenRows(items, 1)
  for (let count = 2; count <= items.length; count++) {
    const attempt = evenRows(items, count)
    if (naturalHeight(attempt) * leastHeight > space) break
    rows = attempt
  }
  const height = Math.min(space, naturalHeight(rows) / leastWidth)
  const stretch = height / naturalHeight(rows)
  return { rows: rows.map((row) => ({ items: row, height: (1.5 / row.length) * stretch })), height }
}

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
