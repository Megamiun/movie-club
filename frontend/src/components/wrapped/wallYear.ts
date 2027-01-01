import { type Box, type Cells, cutOut, type MovieWall, offCenter, type WallYear } from './wallGrid'

/** The display font's digits, for a font size of 1. */
export const DIGIT = { width: 0.485, height: 0.875 }
/** From one line to the next, for a font size of 1, when they are as close as they get. */
export const LINE_HEIGHT = 0.98
const LINE_GAP = LINE_HEIGHT - DIGIT.height
/** The most space between two lines, for a digit 1 tall. More, and they stop reading as one year. */
const WIDEST_LINE_GAP = 0.25
/** How much of its place the year fills. */
const FILL = 0.86
/** How much of the height of a place that was picked to centre the year its digits have to fill. */
const LEAST_HEIGHT_FILL = 0.8
/** Differences in centring under this can't be seen. */
export const SAME_CENTER = 0.005

/** The cells of a grid that the year takes. */
export interface YearBlock extends Cells {
  across: number
  down: number
}

const fit = ({ left, right, top, bottom }: Box, digits: number) =>
  Math.min(((right - left) * FILL) / (DIGIT.width * digits), ((bottom - top) * FILL) / DIGIT.height)

const textIn = (text: string, { left, right, top, bottom }: Box) => ({
  text,
  center: (left + right) / 2,
  middle: (top + bottom) / 2,
})

/** Writes the year in a place [down] posters tall, in 1, 2 or 4 lines. */
function write(year: string, box: Box, lineCount: number, down: number, fill = FILL): WallYear {
  const tall = box.bottom - box.top
  const digits = year.length / lineCount
  const size = Math.min(
    ((box.right - box.left) * FILL) / (DIGIT.width * digits),
    (tall * fill) / (DIGIT.height * lineCount + LINE_GAP * (lineCount - 1)),
  )
  const digit = size * DIGIT.height
  const even = (tall - digit * lineCount) / (lineCount + 1)
  const gap = Math.max(size * LINE_GAP, Math.min(even, digit * WIDEST_LINE_GAP))
  // Four digits in four rows line up with the posters beside them.
  const step = lineCount === 4 && down === 4 ? tall / 4 : digit + gap
  const { center, middle } = textIn(year, box)
  const lines = Array.from({ length: lineCount }, (_, line) => ({
    text: year.slice(line * digits, (line + 1) * digits),
    center,
    middle: middle + (line - (lineCount - 1) / 2) * step,
  }))
  return { size, lines }
}

/** Writes the year in the middle of a grid, on one line or two, whichever gives larger digits. */
export function writeInside(year: string, block: YearBlock): MovieWall {
  const { across, down, radius } = block
  const { box, posters } = cutOut(block, across, down)
  const [one, two] = [1, 2].map((lineCount) => write(year, box, lineCount, down, across * down === 1 ? 0.95 : FILL))
  return { radius, posters, year: one.size > two.size ? one : two }
}

/** Writes half of the year in each of two cells that touch at a corner, in the middle of a grid. */
export function writeDiagonally(year: string, { columns, rows, cells, radius }: Cells): MovieWall {
  const second = Math.floor(rows / 2) * columns + Math.floor(columns / 2)
  const places = [second - columns - 1, second]
  return {
    radius,
    posters: cells.filter((_, index) => !places.includes(index)),
    year: {
      size: fit(cells[second], 2),
      lines: places.map((place, half) => textIn(year.slice(half * 2, half * 2 + 2), cells[place])),
    },
  }
}

/** Places the year as well as it can go in a grid that has [across] by [down] cells free for it. */
export function placeYear(year: string, block: YearBlock): MovieWall {
  const { across, down, columns, rows, cells, radius } = block
  const usual = writeInside(year, block)
  const taken = across * down

  if (taken === 2) {
    const ways = [
      ...(columns > 1 ? [writeInside(year, { ...block, across: 2, down: 1 })] : []),
      writeInside(year, { ...block, across: 1, down: 2 }),
      writeDiagonally(year, block),
    ]
    return ways.reduce((best, next) => (offCenter(next) < offCenter(best) - SAME_CENTER ? next : best))
  }
  if (taken === 8 && columns >= 4 && rows >= 4) return writeInside(year, { ...block, across: 4, down: 2 })

  const centered = across % 2 === columns % 2 ? undefined : centeredYear(year, block)
  if (centered && centered.year.size >= usual.year.size * 0.9) return centered

  const { box, posters } = cutOut(block, across, down)
  if (across === 4 && down === 1) {
    const row = cells.filter(({ left, right, top }) => top === box.top && left >= box.left && right <= box.right)
    const lines = row.map((cell, digit) => textIn(year[digit], cell))
    return { radius, posters, year: { size: fit(row[0], 1), lines } }
  }
  if (down >= 4 && usual.year.lines.length === 2) {
    const digitPerLine = write(year, box, 4, down, 0.92)
    if (digitPerLine.size >= usual.year.size * 0.8) return { radius, posters, year: digitPerLine }
  }
  return usual
}

/** The same number of cells in another shape, one that is exactly in the middle of the grid. */
function centeredYear(year: string, block: YearBlock): MovieWall | undefined {
  const { across, down, columns, rows, radius } = block
  const walls = Array.from({ length: columns - 1 }, (_, index) => index + 1).flatMap((wide) => {
    const long = (across * down) / wide
    if (!Number.isInteger(long) || long >= rows) return []
    if ((columns - wide) % 2 === 1 || (rows - long) % 2 === 1) return []
    const { box, posters } = cutOut(block, wide, long)
    return (long >= 4 && wide === 1 ? [4] : [1, 2]).flatMap((lineCount) => {
      const written = write(year, box, lineCount, long, lineCount === 4 ? 0.92 : FILL)
      const filled = (written.size * DIGIT.height * lineCount) / (box.bottom - box.top)
      return filled >= LEAST_HEIGHT_FILL ? [{ radius, posters, year: written }] : []
    })
  })
  return walls.length === 0 ? undefined : walls.reduce((a, b) => (b.year.size > a.year.size ? b : a))
}
