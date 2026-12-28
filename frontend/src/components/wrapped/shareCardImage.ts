import { canvasToPng, drawPoster, loadCorsImage, loadPoster } from '../../utils/canvas'
import { initials } from '../../utils/members'
import type { ShareCard, StoryPerson } from './story'
import { posterAt } from './units'

const WIDTH = 1080
const HEIGHT = 1920
const PADDING = 90
/** Clear of the bars Instagram lays over the top and bottom of a Story. */
const TOP = 230
const BOTTOM = 1660
const BODY_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const MAX_POSTERS = 6

/** Draws one scene as a 1080x1920 PNG (Instagram Stories' 9:16). */
export async function renderShareCard(card: ShareCard, colors: [string, string], footer: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported in this browser')

  const [posters, photos] = await Promise.all([
    Promise.all((card.posterUrls ?? []).slice(0, MAX_POSTERS).map((url) => loadPoster(posterAt(url, 500)))),
    Promise.all((card.people ?? []).map(loadPhoto)),
    document.fonts.load('100px Anton').catch(() => []),
  ])

  drawBackground(ctx, colors)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#ffffff'

  ctx.font = `600 46px ${BODY_FONT}`
  let y = drawLines(ctx, wrap(ctx, card.kicker), TOP, 60)

  y += 24
  const headline = fitHeadline(ctx, card.headline.toUpperCase())
  y = drawLines(ctx, headline.lines, y, headline.size * 1.18)

  ctx.font = `600 44px ${BODY_FONT}`
  const lines = card.lines.flatMap((line) => wrap(ctx, line))
  let top = y + 50
  if (card.people?.length) {
    const radius = posters.length > 0 ? 95 : 190
    drawPeople(ctx, card.people, photos, top + radius, radius)
    top += radius * 2 + 50
  }
  // Without posters the text is the picture, so it sits in the middle of the space instead of along the bottom.
  const lowest = BOTTOM - lines.length * 64
  const linesTop = posters.length > 0 ? lowest : Math.max(top, (top + lowest) / 2)
  ctx.font = `600 44px ${BODY_FONT}`
  drawLines(ctx, lines, linesTop, 64)
  drawPosters(ctx, posters, top, linesTop - 50)

  ctx.globalAlpha = 0.75
  ctx.font = `600 36px ${BODY_FONT}`
  ctx.fillText(footer, WIDTH / 2, BOTTOM + 50)

  return canvasToPng(canvas)
}

function drawBackground(ctx: CanvasRenderingContext2D, colors: [string, string]) {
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
}

function wrap(ctx: CanvasRenderingContext2D, text: string): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word
    if (line && ctx.measureText(candidate).width > WIDTH - PADDING * 2) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  }
  return line ? [...lines, line] : lines
}

function fitHeadline(ctx: CanvasRenderingContext2D, text: string): { lines: string[]; size: number } {
  for (let size = 170; ; size -= 10) {
    ctx.font = `400 ${size}px Anton, Impact, sans-serif`
    const lines = wrap(ctx, text)
    const fits = lines.length <= 3 && lines.every((line) => ctx.measureText(line).width <= WIDTH - PADDING * 2)
    if (fits || size <= 60) return { lines, size }
  }
}

function drawLines(ctx: CanvasRenderingContext2D, lines: string[], top: number, lineHeight: number): number {
  lines.forEach((line, index) => ctx.fillText(line, WIDTH / 2, top + index * lineHeight))
  return top + lines.length * lineHeight
}

/** Null falls back to initials: a missing photo must not cost the member the whole image. The extra query keeps the
 * browser from reusing the copy it cached for the page's own `<img>`, which was fetched without CORS. */
async function loadPhoto(person: StoryPerson): Promise<HTMLImageElement | null> {
  if (!person.photoUrl) return null
  return loadCorsImage(`${person.photoUrl}?share=1`).catch(() => null)
}

function drawPeople(
  ctx: CanvasRenderingContext2D,
  people: StoryPerson[],
  photos: (HTMLImageElement | null)[],
  centerY: number,
  radius: number,
) {
  const step = radius * 2 + 70
  people.forEach((person, index) => {
    const x = WIDTH / 2 + (index - (people.length - 1) / 2) * step
    ctx.fillStyle = person.color
    ctx.beginPath()
    ctx.arc(x, centerY, radius + 10, 0, Math.PI * 2)
    ctx.fill()
    const photo = photos[index]
    if (photo) {
      drawPoster(ctx, photo, x - radius, centerY - radius, radius * 2, radius * 2, radius)
    } else {
      ctx.save()
      ctx.fillStyle = '#15111f'
      ctx.textBaseline = 'middle'
      ctx.font = `400 ${radius * 0.8}px Anton, Impact, sans-serif`
      ctx.fillText(initials(person.name), x, centerY)
      ctx.restore()
    }
    ctx.fillStyle = '#ffffff'
  })
}

function drawPosters(ctx: CanvasRenderingContext2D, posters: HTMLImageElement[], top: number, bottom: number) {
  if (posters.length === 0 || bottom - top < 150) return
  const columns = posters.length <= 3 ? posters.length : posters.length === 4 ? 2 : 3
  const rows = Math.ceil(posters.length / columns)
  const gap = 32
  const widthByRow = (WIDTH - PADDING * 2 - gap * (columns - 1)) / columns
  const widthByColumn = ((bottom - top - gap * (rows - 1)) / rows) * (2 / 3)
  const width = Math.min(widthByRow, widthByColumn, 560)
  const height = width * 1.5
  const gridTop = top + (bottom - top - rows * height - (rows - 1) * gap) / 2

  posters.forEach((poster, index) => {
    const row = Math.floor(index / columns)
    const inRow = Math.min(columns, posters.length - row * columns)
    const rowLeft = (WIDTH - inRow * width - (inRow - 1) * gap) / 2
    drawPoster(ctx, poster, rowLeft + (index % columns) * (width + gap), gridTop + row * (height + gap), width, height)
  })
}
