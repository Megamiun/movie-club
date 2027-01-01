import { canvasToPng, drawPoster, loadCorsImage, loadPoster } from '../../utils/canvas'
import { CRACK, crackFade } from './crack'
import { layoutWall } from './movieWall'
import { sizeBlock } from './shareBlocks'
import { peopleOf, posterUrlsOf, type ShareCard } from './shareCard'
import { body, BOTTOM, display, HEIGHT, INNER, SharePen, TOP, WIDTH, type Images } from './sharePen'
import { posterAt, posterWidthFor } from './units'
import { CUT_AT_TOP } from './wallGrid'

const WALL_STRIP = { least: TOP / WIDTH, min: TOP / WIDTH, max: 260 / WIDTH }
const MIN_GAP = 56
const MAX_GAP = 110
/** The opening slide's tilt. */
const COLLAGE_TILT = (-9 * Math.PI) / 180
const COLLAGE_GAP = 14

/** Draws one scene as a 1080x1920 PNG (Instagram Stories' 9:16). */
export async function renderShareCard(card: ShareCard, colors: [string, string]): Promise<Blob> {
  return canvasToPng(await drawShareCard(card, colors))
}

export async function drawShareCard(card: ShareCard, colors: [string, string]): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported in this browser')

  const [images, collage] = await Promise.all([
    loadImages(card),
    Promise.all(backdropPosters(card).map((url) => loadPoster(url).catch(() => null))),
    document.fonts.load('100px Anton').catch(() => []),
  ])
  const pen = new SharePen(ctx, images)
  drawBackground(ctx, colors)

  const loaded = collage.filter((image) => image !== null)
  if (card.backdrop?.kind === 'collage') {
    drawCollage(pen, card.headline ?? '', loaded)
  } else if (card.backdrop?.kind === 'wall') {
    drawWall(pen, card.headline ?? '', loaded)
  } else {
    if (card.backdrop?.kind === 'crack') drawCrack(ctx, card.backdrop.hasClosingLine)
    if (card.backdrop?.kind === 'circles') drawCircles(ctx, card.backdrop.colors)
    drawStack(pen, card)
  }
  return canvas
}

function backdropPosters({ headline, backdrop }: ShareCard): string[] {
  if (backdrop?.kind === 'collage') return backdrop.posterUrls.map((url) => posterAt(url, 185))
  if (backdrop?.kind !== 'wall') return []
  const { posters } = wallLayout(headline ?? '', backdrop.posterUrls.length)
  return backdrop.posterUrls.map((url, index) =>
    posterAt(url, posterWidthFor(posters[index].right - posters[index].left)),
  )
}

/** A missing image must not cost the member the whole picture, so it is null and the pen draws a stand-in. */
async function loadImages(card: ShareCard): Promise<Images> {
  const posters = posterUrlsOf(card).map(
    async (url) => [url, await loadPoster(posterAt(url, 500)).catch(() => null)] as const,
  )
  const photos = peopleOf(card)
    .flatMap((person) => person.photoUrl ?? [])
    .map(async (url) => [url, await loadPhoto(url)] as const)
  return new Map(await Promise.all([...posters, ...photos]))
}

/** The extra query keeps the browser from reusing the copy it cached for the page's own `<img>`, which was fetched
 * without CORS. */
function loadPhoto(url: string): Promise<HTMLImageElement | null> {
  return loadCorsImage(`${url}?share=1`).catch(() => null)
}

function drawBackground(ctx: CanvasRenderingContext2D, colors: [string, string]) {
  ctx.save()
  ctx.fillStyle = '#0c0a14'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  const glows: [string, number, number][] = [
    [colors[0], WIDTH * 0.25, HEIGHT * 0.12],
    [colors[1], WIDTH * 0.8, HEIGHT * 0.88],
  ]
  for (const [color, x, y] of glows) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 950)
    glow.addColorStop(0, `${color}90`)
    glow.addColorStop(1, `${color}00`)
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }
  ctx.restore()
}

function drawCrack(ctx: CanvasRenderingContext2D, hasClosingLine: boolean) {
  ctx.save()
  ctx.scale(WIDTH / 100, HEIGHT / 178)
  const fade = ctx.createLinearGradient(0, 0, 0, 178)
  for (const { at, opacity } of crackFade(hasClosingLine)) {
    fade.addColorStop(at, `rgba(255, 255, 255, ${opacity * 0.85})`)
  }
  ctx.strokeStyle = fade
  ctx.lineWidth = 0.9
  ctx.shadowColor = '#ffffff'
  ctx.shadowBlur = 24
  ctx.stroke(new Path2D(CRACK))
  ctx.restore()
}

function drawCircles(ctx: CanvasRenderingContext2D, colors: [string, string]) {
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = 0.4
  const radius = WIDTH * 0.46
  colors.forEach((color, index) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(WIDTH / 2 + (index === 0 ? -1 : 1) * radius * 0.42, HEIGHT * 0.56, radius, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}

/** The space for a headline: one line of the largest size, or two smaller ones. */
const HEADLINE_HEIGHT = 230
const LARGEST = 170
const SMALLEST_LINE = 95

/** Kicker and headline. Every headline takes the same height, whatever its length, so that the pictures below don't change
 * size with it. One that brings its own line break is taller, but always the same. */
function drawTitle(pen: SharePen, card: ShareCard, top: number): number {
  const kickerFont = body(44, 500)
  const y = pen.lines(pen.wrap(card.kicker, kickerFont, INNER), WIDTH / 2, top, kickerFont, 58) + 16
  if (card.headline === null) return y
  const text = card.headline.toUpperCase()
  const fits = (lines: string[], size: number) => lines.every((line) => pen.width(line, display(size)) <= INNER)
  const draw = (lines: string[], size: number) => pen.lines(lines, WIDTH / 2, y, display(size), size * 1.18)

  const ownLines = text.split('\n')
  let size = LARGEST
  while (size > SMALLEST_LINE && !fits(ownLines, size)) size -= 5
  if (ownLines.length > 1) return draw(ownLines, size)
  if (fits(ownLines, size)) {
    draw(ownLines, size)
  } else {
    let lines: string[]
    do {
      size -= 5
      lines = pen.wrap(text, display(size), INNER, 2)
    } while (
      size > 60 &&
      (!fits(lines, size) || lines.length * size * 1.18 > HEADLINE_HEIGHT || lines.at(-1)?.endsWith('…'))
    )
    draw(lines, size)
  }
  return y + HEADLINE_HEIGHT
}

/** The headline, then the blocks. Blocks that can grow share the room that is left, and what remains after that goes
 * between them. */
function drawStack(pen: SharePen, card: ShareCard) {
  const top = drawTitle(pen, card, TOP) + 50
  const blocks = card.blocks.map((block) => sizeBlock(pen, block))
  const room = BOTTOM - top
  const needed = blocks.reduce((sum, block) => sum + block.minHeight, 0) + MIN_GAP * (blocks.length - 1)
  const growth = blocks.reduce((sum, block) => sum + block.maxHeight - block.minHeight, 0)
  const share = growth > 0 ? Math.min(1, Math.max(0, room - needed) / growth) : 0
  const heights = blocks.map((block) => block.minHeight + (block.maxHeight - block.minHeight) * share)
  const used = heights.reduce((sum, height) => sum + height, 0)
  const gap = blocks.length > 1 ? Math.min(MAX_GAP, Math.max(MIN_GAP, (room - used) / (blocks.length + 1))) : 0
  const total = used + gap * (blocks.length - 1)

  pen.scoped(() => {
    const scale = Math.min(1, room / total)
    pen.ctx.translate((WIDTH * (1 - scale)) / 2, top + Math.max(0, room - total) * 0.4)
    pen.ctx.scale(scale, scale)
    let y = 0
    blocks.forEach((block, index) => {
      block.draw(y, heights[index])
      y += heights[index] + gap
    })
  })
}

/** The opening slide's tilted wall, dimmed behind the headline. */
function drawCollage(pen: SharePen, headline: string, posters: HTMLImageElement[]) {
  const { ctx } = pen
  const { cells, width } = collageCells(posters.length)
  pen.scoped(() => {
    ctx.translate(WIDTH / 2, HEIGHT / 2)
    ctx.rotate(COLLAGE_TILT)
    ctx.globalAlpha = 0.45
    if (posters.length > 0) {
      cells.forEach(({ x, y }, index) =>
        drawPoster(
          ctx,
          posters[index % posters.length],
          x - width / 2,
          y - width * 0.75,
          width,
          width * 1.5,
          width / 12,
        ),
      )
    }
  })
  pen.scoped(() => {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)'
    ctx.shadowBlur = 90
    pen.middleText(headline, WIDTH / 2, HEIGHT / 2, display(302), '#ffffff', 'center')
  })
}

const wallLayout = (year: string, count: number) => layoutWall(year, count, HEIGHT / WIDTH, WALL_STRIP)

/** The wall slide, in watching order. */
function drawWall(pen: SharePen, year: string, posters: HTMLImageElement[]) {
  const wall = wallLayout(year, posters.length)
  for (const { text, center, middle } of wall.year.lines) {
    pen.middleText(text, center * WIDTH, middle * WIDTH, display(wall.year.size * WIDTH), '#ffffff', 'center')
  }
  wall.posters.forEach((poster, index) => {
    // Whole pixels, so that no seams show between posters.
    const left = Math.round(poster.left * WIDTH)
    const top = Math.round(poster.top * WIDTH)
    const width = Math.round(poster.right * WIDTH) - left
    const height = Math.round(poster.bottom * WIDTH) - top
    drawPoster(pen.ctx, posters[index], left, top, width, height, wall.radius * WIDTH, CUT_AT_TOP)
  })
}

/** The centres of a staggered grid that covers the tilted image. The ones in plain view come first, and there are at
 * least [count] of them, so every poster is seen before any repeats at the edges. */
function collageCells(count: number): { cells: { x: number; y: number }[]; width: number } {
  const reach = Math.hypot(WIDTH, HEIGHT) / 2
  for (let width = 270; ; width -= 3) {
    const stepX = width + COLLAGE_GAP
    const stepY = width * 1.5 + COLLAGE_GAP
    const columns = Math.ceil(reach / stepX)
    const rows = Math.ceil(reach / stepY) + 1
    const visible: { x: number; y: number }[] = []
    const cut: { x: number; y: number }[] = []
    for (let row = -rows; row <= rows; row++) {
      for (let column = -columns; column <= columns; column++) {
        const x = column * stepX
        const y = (row + (column % 2 === 0 ? 0 : 0.5)) * stepY
        const screenX = x * Math.cos(COLLAGE_TILT) - y * Math.sin(COLLAGE_TILT)
        const screenY = x * Math.sin(COLLAGE_TILT) + y * Math.cos(COLLAGE_TILT)
        const isVisible = Math.abs(screenX) < WIDTH / 2 - width / 4 && Math.abs(screenY) < HEIGHT / 2 - width / 4
        ;(isVisible ? visible : cut).push({ x, y })
      }
    }
    if (visible.length >= count || width <= 60) return { cells: [...visible, ...cut], width }
  }
}
