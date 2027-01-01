/** Geometry of the movie wall. Lengths are relative to the width of the image. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface WallYear {
  size: number
  lines: { text: string; center: number; middle: number }[]
}

export interface MovieWall {
  year: WallYear
  /** Of the posters' corners. */
  radius: number
  /** In watching order. */
  posters: Box[]
}

/** The height of the empty strip above the posters. It only goes under [min], down to [least], where that lets the
 * posters reach both sides. */
export interface Strip {
  least: number
  min: number
  max: number
}

export interface Space {
  height: number
  strip: Strip
}

export interface Cells {
  columns: number
  rows: number
  radius: number
  cells: Box[]
}

export interface GridOptions {
  /** Leaves no gaps, however few posters there are in a row. */
  isTight?: boolean
  /** Spaces the posters where they can't reach both sides. */
  isSpaced?: boolean
}

interface Spacing {
  gap: number
  side: number
  bottom: number
  radius: number
  /** The least and the most height of a poster that is 1 wide. */
  shortest: number
  tallest: number
}

export const POSTER = 1.5
/** The share of a poster's height that may be cut, and of its width. */
const HEIGHT_CUT = 0.07
const WIDTH_CUT = 0.1
/** How much of the cut in height comes off the top, where posters have less to lose. */
export const CUT_AT_TOP = 5 / 7

/** More posters in a row than this go edge to edge. */
const MOST_SPACED_COLUMNS = 4
export const SPACED: Spacing = {
  gap: 0.014,
  side: 0.025,
  bottom: 0.02,
  radius: 0.012,
  shortest: POSTER,
  tallest: POSTER,
}
export const TIGHT: Spacing = {
  gap: 0,
  side: 0,
  bottom: 0,
  radius: 0,
  shortest: POSTER * (1 - HEIGHT_CUT),
  tallest: POSTER / (1 - WIDTH_CUT),
}
/** The widest space that goes evenly around every poster. Where it would be wider, the sides take the rest. */
const WIDEST_EVEN_SPACE = 0.0185
const WIDEST_SPACE = 0.03

export const spacingFor = (columns: number) => (columns > MOST_SPACED_COLUMNS ? TIGHT : SPACED)

export function grid(
  left: number,
  top: number,
  columns: number,
  rows: number,
  width: number,
  height: number,
  gap: number,
): Box[] {
  return Array.from({ length: rows * columns }, (_, index) => {
    const x = left + (index % columns) * (width + gap)
    const y = top + Math.floor(index / columns) * (height + gap)
    return { left: x, top: y, right: x + width, bottom: y + height }
  })
}

/** Where posters [content] tall start: in the middle of the image, unless the strip or the bottom is in the way. */
export const topOf = (content: number, { height, strip }: Space, bottom: number) =>
  Math.min(Math.max(strip.max, (height - content) / 2), height - bottom - content)

/** The largest grid that fits, with posters at least [shortest] times as tall as they are wide. */
export function fitGrid(
  columns: number,
  rows: number,
  space: Space,
  shortest: number,
  { isTight = false, isSpaced = false }: GridOptions = {},
): Cells {
  const { height, strip } = space
  const edgeToEdge = (rows * TIGHT.shortest) / columns
  if (columns > MOST_SPACED_COLUMNS && edgeToEdge > height - strip.min) {
    if (edgeToEdge <= height - strip.least) {
      if (shortest === TIGHT.shortest) {
        const width = 1 / columns
        const cells = grid(0, height - edgeToEdge, columns, rows, width, width * shortest, 0)
        return { columns, rows, radius: 0, cells }
      }
    } else if (isSpaced) {
      const spaced = spacedGrid(columns, rows, space)
      if (spaced) return spaced
    }
  }
  const { gap, side, bottom, radius, tallest } = isTight ? TIGHT : spacingFor(columns)
  const room = height - strip.min - bottom - gap * (rows - 1)
  const width = Math.min((1 - side * 2 - gap * (columns - 1)) / columns, room / (rows * shortest))
  const wanted = Math.min(Math.max(width * POSTER, (room - strip.max + strip.min) / rows), room / rows)
  const tall = Math.min(Math.max(wanted, width * shortest), width * tallest)
  const top = topOf(rows * tall + gap * (rows - 1), space, bottom)
  const start = (1 - width * columns - gap * (columns - 1)) / 2
  return { columns, rows, radius, cells: grid(start, top, columns, rows, width, tall, gap) }
}

function spacedGrid(columns: number, rows: number, { height, strip }: Space): Cells | undefined {
  const { shortest } = TIGHT
  const { radius, bottom, gap } = SPACED
  const missing = (rows * shortest) / columns - height + strip.min
  const even = missing / (rows * ((shortest * (columns + 1)) / columns - 1))
  if (even >= WIDEST_SPACE) return undefined
  if (even <= WIDEST_EVEN_SPACE) {
    const width = (1 - even * (columns + 1)) / columns
    return { columns, rows, radius, cells: grid(even, strip.min, columns, rows, width, width * shortest, even) }
  }
  const tall = (height - strip.min - bottom - gap * (rows - 1)) / rows
  const width = tall / shortest
  const start = (1 - width * columns - gap * (columns - 1)) / 2
  return { columns, rows, radius, cells: grid(start, strip.min, columns, rows, width, tall, gap) }
}

/** Takes [across] by [down] cells out of the middle of a grid, for the year. */
export function cutOut({ columns, rows, cells }: Cells, across: number, down: number): { box: Box; posters: Box[] } {
  const column = columns === 2 ? 1 : Math.floor((columns - across) / 2)
  const row = Math.floor((rows - down) / 2)
  const isCut = (index: number) => {
    const x = (index % columns) - column
    const y = Math.floor(index / columns) - row
    return x >= 0 && x < across && y >= 0 && y < down
  }
  const first = cells[row * columns + column]
  const last = cells[(row + down - 1) * columns + column + across - 1]
  return {
    box: { left: first.left, top: first.top, right: last.right, bottom: last.bottom },
    posters: cells.filter((_, index) => !isCut(index)),
  }
}

const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2

/** How far the year is from the middle of the posters, sideways plus up or down. */
export function offCenter({ posters, year }: MovieWall): number {
  const center = middleOf(year.lines.map((line) => line.center))
  const middle = middleOf(year.lines.map((line) => line.middle))
  return Math.abs(center - 0.5) + Math.abs(middle - middleOf(posters.flatMap(({ top, bottom }) => [top, bottom])))
}

export const posterWidth = ({ posters: [{ left, right }] }: MovieWall) => right - left
export const sideBorder = ({ posters }: MovieWall) => Math.min(...posters.map(({ left }) => left))
export const spaceUnder = ({ posters }: MovieWall, { height }: Space) =>
  height - Math.max(...posters.map(({ bottom }) => bottom))
