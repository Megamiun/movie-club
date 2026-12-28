import { canvasToPng, drawPoster, loadCorsImage, loadPoster } from '../../utils/canvas'
import { CRACK } from './crack'
import { sizeBlock } from './shareBlocks'
import { peopleOf, posterUrlsOf, type ShareCard } from './shareCard'
import { body, display, HEIGHT, INNER, SharePen, WIDTH, type Images } from './sharePen'
import type { StoryPerson } from './story'
import { posterAt } from './units'

/** Clear of the bars Instagram lays over the top and bottom of a Story. */
const TOP = 220
const BOTTOM = 1720
const MIN_GAP = 56
const MAX_GAP = 110
/** The strip across the middle of a collage that holds the headline. */
const COLLAGE_BAND = 640

/** Draws one scene as a 1080x1920 PNG (Instagram Stories' 9:16). */
export async function renderShareCard(card: ShareCard, colors: [string, string]): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported in this browser')

  const [images, collage] = await Promise.all([
    loadImages(card),
    Promise.all(
      (card.backdrop?.kind === 'collage' ? card.backdrop.posterUrls : []).map((url) =>
        loadPoster(posterAt(url, 185)).catch(() => null),
      ),
    ),
    document.fonts.load('100px Anton').catch(() => []),
  ])
  const pen = new SharePen(ctx, images)
  drawBackground(ctx, colors)

  if (card.backdrop?.kind === 'collage') {
    const loaded = collage.filter((image) => image !== null)
    drawCollage(pen, card, card.backdrop.person, loaded)
  } else {
    if (card.backdrop?.kind === 'crack') drawCrack(ctx)
    if (card.backdrop?.kind === 'circles') drawCircles(ctx, card.backdrop.colors)
    drawStack(pen, card)
  }
  return canvasToPng(canvas)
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

/** Starts under the title, so that the crack never strikes through it. */
function drawCrack(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.scale(WIDTH / 100, HEIGHT / 178)
  const fade = ctx.createLinearGradient(0, 38, 0, 60)
  fade.addColorStop(0, 'rgba(255, 255, 255, 0)')
  fade.addColorStop(1, 'rgba(255, 255, 255, 0.85)')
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

/** Kicker and headline. The headline takes a second line when it contains a line break, or when one line would make it
 * small. */
function drawTitle(pen: SharePen, card: ShareCard, top: number, largest: number): number {
  const kickerFont = body(44, 500)
  const y = pen.lines(pen.wrap(card.kicker, kickerFont, INNER), WIDTH / 2, top, kickerFont, 58) + 16
  if (card.headline === null) return y
  const text = card.headline.toUpperCase()
  for (const { maxLines, smallest } of [
    { maxLines: 1, smallest: 115 },
    { maxLines: 2, smallest: 60 },
  ]) {
    for (let size = largest; size >= smallest; size -= 5) {
      const lines = pen.wrap(text, display(size), INNER)
      const fits = lines.length <= maxLines && lines.every((line) => pen.width(line, display(size)) <= INNER)
      if (fits) return pen.lines(lines, WIDTH / 2, y, display(size), size * 1.18)
    }
  }
  return pen.lines(pen.wrap(text, display(60), INNER, 3), WIDTH / 2, y, display(60), 72)
}

/** The headline, then the blocks. Blocks that can grow share the room that is left, and what remains after that goes
 * between them. */
function drawStack(pen: SharePen, card: ShareCard) {
  const top = drawTitle(pen, card, TOP, 170) + 50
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

/** Every poster of the year, in rows above and below the headline. */
function drawCollage(pen: SharePen, card: ShareCard, person: StoryPerson, posters: HTMLImageElement[]) {
  const space = HEIGHT - COLLAGE_BAND
  const rows = collageRows(posters.length, space)
  const above = Math.ceil(rows / 2)
  const rowHeight = space / rows
  let next = 0
  for (let row = 0; row < rows; row++) {
    const inRow = Math.ceil((posters.length - next) / (rows - row))
    const width = WIDTH / inRow
    const top = row * rowHeight + (row >= above ? COLLAGE_BAND : 0)
    for (let column = 0; column < inRow; column++) {
      drawPoster(pen.ctx, posters[next++], column * width + 4, top + 4, width - 8, rowHeight - 8, 10)
    }
  }

  const center = above * rowHeight + COLLAGE_BAND / 2
  pen.person(person, WIDTH / 2, center - 158, 125)
  drawTitle(pen, card, center + 2, 200)
}

/** The number of rows that leaves the posters closest to their own 2:3 shape. */
function collageRows(count: number, space: number): number {
  let best = 1
  let bestError = Infinity
  for (let rows = 1; rows <= count; rows++) {
    const aspect = WIDTH / (count / rows) / (space / rows)
    const error = Math.abs(Math.log(aspect / (2 / 3)))
    if (error < bestError) {
      best = rows
      bestError = error
    }
  }
  return best
}
