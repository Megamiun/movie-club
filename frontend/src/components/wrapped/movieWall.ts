import {
  type Cells,
  fitGrid,
  grid,
  type GridOptions,
  type MovieWall,
  offCenter,
  POSTER,
  posterWidth,
  sideBorder,
  SPACED,
  type Space,
  spaceUnder,
  spacingFor,
  type Strip,
  TIGHT,
  topOf,
  type WallYear,
} from './wallGrid'
import { DIGIT, LINE_HEIGHT, placeYear, SAME_CENTER, writeDiagonally, writeInside, type YearBlock } from './wallYear'

/** One way to lay out the wall. Lower costs are better. */
interface Candidate {
  cost: number
  build: () => MovieWall
  /** Only when the year is inside a grid. */
  block?: YearBlock
}

/** What the cost of a wall depends on. Every poster has the same size. */
interface Look {
  count: number
  /** Of the first poster. */
  left: number
  width: number
  tall: number
  radius: number
  year: WallYear
}

interface Shape {
  columns: number
  across: number
  down: number
}

interface Options extends GridOptions {
  /** Only tries the year inside a grid of this shape. */
  shape?: Shape
}

const YEAR_GAP = 0.014
/** The most of a grid that the year takes. */
const MOST_YEAR = 0.25
/** The most space under a grid that goes edge to edge. */
const MOST_UNDER = 0.05
/** Space under spaced posters that is large enough to look empty. */
const EMPTY = 160 / 1080
/** How tall the digits have to stay for posters to be wider than they would be. */
const LEAST_DIGIT = 110 / 1080
const LEAST_DIGIT_IN_FULL_WALL = 140 / 1080
/** The year goes inside the grid unless another place has posters this much wider, or covers this much more. */
const CLEARLY_WIDER = 1.03
const CLEARLY_MORE = 0.04
/** How much of its height a vertical year fills. */
const LEAST_COLUMN_FILL = 0.9
/** More of a poster's height than this is only cut to make the posters wider, never the year larger. */
const CUT_FOR_YEAR = 0.05
const EDGE = 0.001

/** Places the year among the posters, in an image [height] times as tall as it is wide. Posters are all the same size, and
 * every row is full. No rule is about a given number of films. */
export function layoutWall(year: string, count: number, height: number, strip: Strip): MovieWall {
  const space = { height, strip }
  let wall = bestWall(year, count, space)
  if (wall.radius === 0) wall = widerWall(wall, year, count, space) ?? wall
  if (wall.radius > 0 && spaceUnder(wall, space) > EMPTY) {
    const closer = bestWall(year, count, space, { isTight: true })
    if (fillsSpace(closer, space) && posterWidth(closer) > posterWidth(wall)) wall = closer
  }
  if (wall.radius === 0 && sideBorder(wall) > EDGE) wall = spacedWall(wall, year, count, space) ?? wall

  for (let columns = 2; columns * columns <= count * 2; columns += 2) {
    const rows = (count + 2) / columns
    if (rows % 2 !== 0) continue
    const split = writeDiagonally(year, fitGrid(columns, rows, space, POSTER))
    const isReadable = split.year.size * DIGIT.height >= LEAST_DIGIT
    const isCloser = offCenter(split) < offCenter(wall) - SAME_CENTER
    if (isReadable && isCloser && posterWidth(split) >= posterWidth(wall) - EDGE) wall = split
  }
  return wall
}

const fillsSpace = (wall: MovieWall, space: Space) =>
  wall.radius === 0 && sideBorder(wall) < EDGE && spaceUnder(wall, space) < EDGE

const columnsOf = ({ posters }: MovieWall) => posters.filter(({ top }) => top === posters[0].top).length

/** Only the best candidate is built, because there are thousands. */
function cheapest(candidates: Candidate[]): { cost: number; wall: MovieWall; block?: YearBlock } | undefined {
  if (candidates.length === 0) return undefined
  const { cost, build, block } = candidates.reduce((best, next) => (next.cost < best.cost ? next : best))
  return { cost, wall: build(), block }
}

function bestWall(year: string, count: number, space: Space, options: Options = {}): MovieWall {
  const inside = cheapest(yearInside(year, count, space, options))
  const others = options.shape
    ? []
    : [cheapest(yearInRow(year, count, space)), cheapest(yearInColumn(year, count, space))].filter((it) => !!it)
  const isBeaten =
    !inside ||
    others.some(
      ({ wall }) =>
        posterWidth(wall) > posterWidth(inside.wall) * CLEARLY_WIDER ||
        covered(wall, space) > covered(inside.wall, space) + CLEARLY_MORE,
    )
  const { wall, block } = isBeaten
    ? [...(inside ? [inside] : []), ...others].reduce((best, next) => (next.cost < best.cost ? next : best))
    : inside
  return block ? placeYear(year, block) : wall
}

const covered = ({ posters }: MovieWall, space: Space) =>
  coveredBy(posters.length, posters[0].right - posters[0].left, posters[0].bottom - posters[0].top, space)

const coveredBy = (count: number, width: number, tall: number, { height, strip }: Space) =>
  (count * width * tall) / (height - strip.min)

/** The weights only mean something next to each other: empty space costs the most, then a year that is hard to read, then
 * cut posters, borders at the sides, and a year off to one side. */
function costOf(look: Look, space: Space, mostCut = 1 - TIGHT.shortest / POSTER): number {
  const { count, left, width, tall, radius, year } = look
  const isForYear = mostCut === CUT_FOR_YEAR
  const posterArea = coveredBy(count, width, tall, space)
  const digits = (year.size * year.size * DIGIT.width * 4 * DIGIT.height) / (space.height - space.strip.min)
  const ratio = tall / width / POSTER
  const cut = 1 - Math.min(ratio, 1 / ratio)
  const allowedCut = ratio > 1 ? 1 - POSTER / TIGHT.tallest : mostCut
  const border = radius === 0 ? left : 0
  const center = year.lines.reduce((sum, line) => sum + line.center, 0) / year.lines.length
  return (
    (1 - posterArea) * 3 +
    (1 - posterArea - digits) * 1.5 +
    Math.max(0, year.size - 0.41) * 5 +
    Math.max(0, 0.218 - year.size) * 5 +
    Math.max(0, 0.145 - year.size) * 40 +
    cut * 2 +
    Math.max(0, cut - allowedCut - 0.0001) * 6 +
    Math.min(0.25, border * (isForYear && border < 0.03 ? 60 : 5)) +
    Math.abs(center - 0.5) * 0.5
  )
}

const between = (from: number, to: number, count: number) =>
  from === to ? [from] : Array.from({ length: count }, (_, step) => from + ((to - from) * step) / (count - 1))

const mostColumns = (count: number) => Math.ceil(Math.sqrt(count)) + 3

/** The blocks of cells that leave [count] posters in a grid with full rows. */
function shapesFor(count: number, columns: number): (Shape & { rows: number })[] {
  return Array.from({ length: columns - 1 }, (_, index) => index + 1).flatMap((across) =>
    [1, 2, 3, 4, 5].flatMap((down) => {
      const rows = (count + across * down) / columns
      const isFull = Number.isInteger(rows) && rows > down
      return isFull && across * down <= columns * rows * MOST_YEAR ? [{ columns, across, down, rows }] : []
    }),
  )
}

function yearInside(year: string, count: number, space: Space, options: Options): Candidate[] {
  const { shape } = options
  const shapes = Array.from({ length: mostColumns(count) - 1 }, (_, index) => index + 2)
    .flatMap((columns) => shapesFor(count, columns))
    .filter(
      ({ columns, across, down }) =>
        !shape || (columns === shape.columns && across === shape.across && down === shape.down),
    )
  return shapes.flatMap(({ columns, rows, across, down }) =>
    between(spacingFor(columns).shortest, POSTER, 8).flatMap((shortest) => {
      const cells: Cells = fitGrid(columns, rows, space, shortest, options)
      const block = { ...cells, across, down }
      const isShort = cells.radius === 0 && space.height - cells.cells[cells.cells.length - 1].bottom > MOST_UNDER
      if (isShort) return []
      const wall = writeInside(year, block)
      const [{ left, right, top, bottom }] = cells.cells
      const look = { count, left, width: right - left, tall: bottom - top, radius: cells.radius, year: wall.year }
      return [{ cost: costOf(look, space), build: () => wall, block }]
    }),
  )
}

/** The ways to split [count] films over two grids that are both [size] posters long where they face each other. */
function pairsOfGrids(count: number, most: number): { size: number; larger: number; smaller: number }[] {
  return Array.from({ length: most }, (_, index) => index + 1)
    .filter((size) => count % size === 0)
    .map((size) => ({ size, larger: Math.ceil(count / size / 2), smaller: Math.floor(count / size / 2) }))
}

function yearInRow(year: string, count: number, space: Space): Candidate[] {
  const { height, strip } = space
  return pairsOfGrids(count, mostColumns(count)).flatMap(({ size: columns, larger, smaller }) => {
    const [above, under] = smaller === 0 ? [larger, 0] : [smaller, larger]
    const { gap, side, bottom, radius, shortest, tallest } = spacingFor(columns)
    const gaps = gap * (Math.max(0, above - 1) + Math.max(0, under - 1)) + YEAR_GAP * 2
    const room = height - strip.min - bottom - gaps
    return between(1, 0.5, 51).flatMap((scale) =>
      between(shortest, Math.min(tallest, POSTER / (1 - CUT_FOR_YEAR)), 31).flatMap((ratio) => {
        const across = (1 - side * 2) * scale
        const width = (across - gap * (columns - 1)) / columns
        const spare = room - (above + under) * width * ratio
        if (spare < 0.07) return []
        const size = Math.min(Math.min(0.95, across) / (DIGIT.width * 4), spare / DIGIT.height)
        const digit = size * DIGIT.height
        const top = topOf(room - spare + gaps + digit, space, bottom)
        const left = (1 - across) / 2
        const yearTop = top + above * (width * ratio + gap) - gap + YEAR_GAP
        const tall = width * ratio
        const wallYear = { size, lines: [{ text: year, center: 0.5, middle: yearTop + digit / 2 }] }
        const build = () => ({
          radius,
          posters: [
            ...grid(left, top, columns, above, width, tall, gap),
            ...grid(left, yearTop + digit + YEAR_GAP, columns, under, width, tall, gap),
          ],
          year: wallYear,
        })
        return [{ cost: costOf({ count, left, width, tall, radius, year: wallYear }, space, CUT_FOR_YEAR), build }]
      }),
    )
  })
}

function yearInColumn(year: string, count: number, space: Space): Candidate[] {
  const { height, strip } = space
  return pairsOfGrids(count, 14).flatMap(({ size: rows, larger: after, smaller: before }) => {
    if (before === 0) return []
    const { gap, side, bottom, radius, shortest, tallest } = spacingFor(before + after)
    const room = height - strip.min - bottom
    const usualRoom = height - strip.max - bottom
    const heights = [...between(room, usualRoom, 7), ...between(usualRoom, room * 0.4, 25)]
    return heights.flatMap((tall) =>
      between(shortest, tallest, 15).flatMap((ratio) => {
        const posterHeight = (tall - gap * (rows - 1)) / rows
        const width = posterHeight / ratio
        const [widthBefore, widthAfter] = [before, after].map((columns) => columns * width + gap * (columns - 1))
        const spare = 1 - side * 2 - widthBefore - widthAfter - gap * 2
        if (spare < 0.075) return []
        const yearHeight = LINE_HEIGHT * 3 + DIGIT.height
        const size = Math.min((spare * 0.86) / DIGIT.width, (tall * 0.97) / yearHeight)
        if (size * yearHeight < tall * LEAST_COLUMN_FILL) return []
        const yearWidth = Math.min(spare, (size * DIGIT.width) / 0.86)
        const start = (1 - widthBefore - widthAfter - gap * 2 - yearWidth) / 2
        const top = topOf(tall, space, bottom)
        const yearLeft = start + widthBefore + gap
        const lines = [...year].map((text, index) => ({
          text,
          center: yearLeft + yearWidth / 2,
          middle: top + tall / 2 + (index - 1.5) * size * LINE_HEIGHT,
        }))
        const wallYear = { size, lines }
        const build = () => ({
          radius,
          posters: [
            ...grid(start, top, before, rows, width, posterHeight, gap),
            ...grid(yearLeft + yearWidth + gap, top, after, rows, width, posterHeight, gap),
          ].sort((a, b) => a.top - b.top || a.left - b.left),
          year: wallYear,
        })
        const look = { count, left: start, width, tall: posterHeight, radius, year: wallYear }
        return [{ cost: costOf(look, space), build }]
      }),
    )
  })
}

/** Fewer, wider posters in a row, when the year stays readable. */
function widerWall(wall: MovieWall, year: string, count: number, space: Space): MovieWall | undefined {
  const leastDigit = spaceUnder(wall, space) > SPACED.bottom ? LEAST_DIGIT : LEAST_DIGIT_IN_FULL_WALL
  const row = cheapest(yearInRow(year, count, space))?.wall
  for (let columns = 5; columns < columnsOf(wall); columns++) {
    const walls = shapesFor(count, columns)
      .filter(({ rows }) => (rows * TIGHT.tallest) / columns >= space.height - space.strip.max)
      .map((shape) => bestWall(year, count, space, { shape, isSpaced: true }))
    if (row && columnsOf(row) === columns) walls.unshift(row)
    const fitting = walls.filter(
      (other) =>
        (other.radius > 0 || fillsSpace(other, space)) &&
        other.year.size * DIGIT.height >= leastDigit &&
        posterWidth(other) > posterWidth(wall) * CLEARLY_WIDER,
    )
    if (fitting.length > 0) return fitting.reduce((best, next) => (next.year.size > best.year.size ? next : best))
  }
  return undefined
}

/** The same wall with space around its posters, because a border at only the sides looks like a mistake. */
function spacedWall(wall: MovieWall, year: string, count: number, space: Space): MovieWall | undefined {
  const shape = cheapest(yearInside(year, count, space, {}))?.block
  const spaced = shape && bestWall(year, count, space, { shape, isSpaced: true })
  return spaced && spaced.radius > 0 ? spaced : spacedRow(wall, year, space)
}

function spacedRow(wall: MovieWall, year: string, { height, strip }: Space): MovieWall | undefined {
  const columns = columnsOf(wall)
  const rows = wall.posters.length / columns
  if (!Number.isInteger(rows)) return undefined
  const above = Math.floor(rows / 2)
  const gap = 0.025
  const width = (1 - gap * (columns + 1)) / columns
  const tall = width * TIGHT.shortest
  const digit = height - strip.min - rows * tall - (rows + 1) * gap
  if (digit < LEAST_DIGIT) return undefined
  const yearTop = strip.min + above * (tall + gap)
  return {
    radius: SPACED.radius,
    posters: [
      ...grid(gap, strip.min, columns, above, width, tall, gap),
      ...grid(gap, yearTop + digit + gap, columns, rows - above, width, tall, gap),
    ],
    year: { size: digit / DIGIT.height, lines: [{ text: year, center: 0.5, middle: yearTop + digit / 2 }] },
  }
}
