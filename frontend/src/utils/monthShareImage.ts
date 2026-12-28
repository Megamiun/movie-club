import { BASE_URL } from '../api/client'

const IMAGE_WIDTH = 1080
const IMAGE_HEIGHT = 1920
const PADDING = 60
const GAP = 40
const COLUMN_GAP = 64
const MAX_ROW_GAP = 150
const CORNER_RADIUS = 16
const HEADER_HEIGHT = 96
/** Taller than `PADDING` alone would give -- Instagram's sticker tray sits near the top of a shared Story and
 * covered the label at a smaller offset. */
const TOP_MARGIN = 160
/** Relative to tile width -- keeps each emoji badge proportional whether the grid is 1 or 4 columns wide. */
const EMOJI_BADGE_RADIUS_RATIO = 0.1
const EMOJI_BADGE_SPACING_RATIO = EMOJI_BADGE_RADIUS_RATIO * 2.4

interface MonthSharePoster {
  url: string
  /** Viewer's own rating emoji(s), quality then sentiment; empty when unrated or the option has no emoji set. */
  emojis: string[]
}

/** Renders a poster grid into a 1080x1920 PNG (Instagram Stories' 9:16). Poster size and outer `PADDING` stay
 * fixed; a sparse grid instead grows the row gap (capped at `MAX_ROW_GAP`) to fill leftover vertical space, only
 * shrinking tiles if it still doesn't fit even at that cap. */
export async function generateMonthShareImage(posters: MonthSharePoster[], label: string): Promise<Blob> {
  if (posters.length === 0) {
    throw new Error('Nothing with a poster to share this month')
  }

  const canvas = document.createElement('canvas')
  canvas.width = IMAGE_WIDTH
  canvas.height = IMAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported in this browser')

  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT)

  ctx.fillStyle = '#f2f2f2'
  ctx.font = '600 52px system-ui, -apple-system, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, IMAGE_WIDTH / 2, TOP_MARGIN + HEADER_HEIGHT / 2)

  const images = await Promise.all(posters.map((poster) => loadImage(poster.url)))

  const columns = columnsFor(images.length)
  const gridTopPadding = TOP_MARGIN + HEADER_HEIGHT
  const availableWidth = IMAGE_WIDTH - PADDING * 2
  const availableHeight = IMAGE_HEIGHT - gridTopPadding - PADDING
  let tileWidth = (availableWidth - COLUMN_GAP * (columns - 1)) / columns
  let tileHeight = tileWidth * 1.5
  const rows = Math.ceil(images.length / columns)
  const naturalGridHeight = rows * tileHeight + (rows - 1) * GAP

  let rowGap = GAP
  let gridHeight = naturalGridHeight
  if (naturalGridHeight > availableHeight) {
    // Doesn't fit even at the base gap -- shrink tiles and gap proportionally instead.
    const scale = availableHeight / naturalGridHeight
    tileWidth *= scale
    tileHeight *= scale
    rowGap *= scale
    gridHeight = availableHeight
  } else if (rows > 1) {
    // Grow the row gap to absorb leftover space instead of leaving blank margin; capped so very few rows
    // don't dump it all into one gap -- the rest becomes symmetric top/bottom margin via `gridTop` below.
    const leftover = availableHeight - naturalGridHeight
    rowGap = GAP + Math.min(leftover / (rows - 1), MAX_ROW_GAP - GAP)
    gridHeight = rows * tileHeight + (rows - 1) * rowGap
  }

  const gridWidth = columns * tileWidth + (columns - 1) * COLUMN_GAP
  const gridTop = gridTopPadding + (availableHeight - gridHeight) / 2
  const gridLeft = PADDING + (availableWidth - gridWidth) / 2

  images.forEach((img, index) => {
    const row = Math.floor(index / columns)
    const col = index % columns
    const itemsInRow = Math.min(columns, images.length - row * columns)
    const rowWidth = itemsInRow * tileWidth + (itemsInRow - 1) * COLUMN_GAP
    const rowLeft = gridLeft + (gridWidth - rowWidth) / 2
    const x = rowLeft + col * (tileWidth + COLUMN_GAP)
    const y = gridTop + row * (tileHeight + rowGap)
    drawPoster(ctx, img, x, y, tileWidth, tileHeight)
    drawEmojiBadges(ctx, posters[index].emojis, x, y, tileWidth)
  })

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to generate the image'))
    }, 'image/png')
  })
}

/** 1-2 posters get one row; more columns as the count grows, so a busy month isn't one long single-file column. */
function columnsFor(count: number): number {
  if (count <= 2) return count
  if (count <= 6) return 2
  if (count <= 12) return 3
  return 4
}

/** TMDB's CDN sends no CORS headers, which would taint the canvas and break `toBlob` -- routed through our own
 * origin instead (see `MediaItemRoutes.kt`'s image-proxy route). */
function toProxiedPosterUrl(url: string): string {
  return `${BASE_URL}/media-items/image-proxy?url=${encodeURIComponent(url)}`
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load a poster image'))
    img.src = toProxiedPosterUrl(url)
  })
}

function drawPoster(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x + CORNER_RADIUS, y)
  ctx.arcTo(x + w, y, x + w, y + h, CORNER_RADIUS)
  ctx.arcTo(x + w, y + h, x, y + h, CORNER_RADIUS)
  ctx.arcTo(x, y + h, x, y, CORNER_RADIUS)
  ctx.arcTo(x, y, x + w, y, CORNER_RADIUS)
  ctx.closePath()
  ctx.clip()

  const imageAspect = img.width / img.height
  const tileAspect = w / h
  let sx = 0
  let sy = 0
  let sw = img.width
  let sh = img.height
  if (imageAspect > tileAspect) {
    sw = img.height * tileAspect
    sx = (img.width - sw) / 2
  } else {
    sh = img.width / tileAspect
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
  ctx.restore()
}

/** Draws each emoji as a circular badge centred on the poster's right edge, half inside the poster and half over
 * the border, starting half a badge-spacing below the top edge and stacking downward. Must run after `drawPoster` releases
 * its clip, or the badge would be cut off. */
function drawEmojiBadges(ctx: CanvasRenderingContext2D, emojis: string[], x: number, y: number, w: number) {
  const radius = w * EMOJI_BADGE_RADIUS_RATIO
  const spacing = w * EMOJI_BADGE_SPACING_RATIO
  emojis.forEach((emoji, index) => {
    const cx = x + w
    const cy = y + spacing * (index + 0.5)
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(10, 10, 10, 0.85)'
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.font = `${radius * 1.05}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(emoji, cx, cy + radius * 0.05)
    ctx.restore()
  })
}
