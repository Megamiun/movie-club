import { BASE_URL } from '../api/client'

const CORNER_RADIUS = 16

/** TMDB's CDN sends no CORS headers, which would taint the canvas and break `toBlob` -- routed through our own
 * origin instead (see `MediaItemRoutes.kt`'s image-proxy route). */
function toProxiedPosterUrl(url: string): string {
  return `${BASE_URL}/media-items/image-proxy?url=${encodeURIComponent(url)}`
}

export function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load an image'))
    img.src = url
  })
}

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/** Draws [img] cropped to fill a rounded rectangle. */
export function drawPoster(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = CORNER_RADIUS,
  /** How much of the height that is cut comes off the top. */
  cutAtTop = 0.5,
) {
  ctx.save()
  roundedRect(ctx, x, y, w, h, radius)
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
    sy = (img.height - sh) * cutAtTop
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
  ctx.restore()
}

/** The rating emojis on a poster's right edge. Sizes are relative to the badge's radius. */
export const EMOJI_BADGE = { color: 'rgba(10, 10, 10, 0.85)', emojiSize: 1.05, spacing: 2.4 }

/** Draws each emoji as a circular badge centred on the poster's right edge, half inside the poster and half over
 * the border, starting half a badge-spacing below the top edge and stacking downward. Must run after `drawPoster` releases
 * its clip, or the badge would be cut off. */
export function drawEmojiBadges(
  ctx: CanvasRenderingContext2D,
  emojis: string[],
  rightEdge: number,
  top: number,
  radius: number,
) {
  emojis.forEach((emoji, index) => {
    const cy = top + radius * EMOJI_BADGE.spacing * (index + 0.5)
    ctx.save()
    ctx.beginPath()
    ctx.arc(rightEdge, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = EMOJI_BADGE.color
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.font = `${radius * EMOJI_BADGE.emojiSize}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(emoji, rightEdge, cy + radius * 0.05)
    ctx.restore()
  })
}

export function loadPoster(url: string): Promise<HTMLImageElement> {
  return loadCorsImage(toProxiedPosterUrl(url))
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return canvasToBlob(canvas, 'image/png')
}

export function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return canvasToBlob(canvas, 'image/jpeg')
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Failed to generate the image'))
      },
      type,
      0.92,
    )
  })
}
