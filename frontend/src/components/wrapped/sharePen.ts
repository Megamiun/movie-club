import type { RatingOption } from '../../api/types'
import { drawPoster, roundedRect } from '../../utils/canvas'
import { contrastTextColor } from '../../utils/color'
import { initials } from '../../utils/members'
import type { StoryMovie, StoryPerson } from './story'

export const WIDTH = 1080
export const HEIGHT = 1920
/** Clear of the bars Instagram lays over the top and bottom of a Story. */
export const TOP = 220
export const BOTTOM = 1720
export const PADDING = 90
export const INNER = WIDTH - PADDING * 2
export const CENTER = WIDTH / 2
export const SOFT = 'rgba(255, 255, 255, 0.72)'

const BODY = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const DISPLAY = 'Anton, Impact, sans-serif'
export const DARK = '#15111f'
/** How much of the big number of a ranking lies over its poster. */
export const NUMERAL_OVERLAP = 0.25
/** Radius of the rating badges on a ranking's small posters, relative to the poster's width. */
export const RATING_BADGE = 0.125

export const body = (size: number, weight = 600) => `${weight} ${size}px ${BODY}`
export const display = (size: number) => `400 ${size}px ${DISPLAY}`

export type Images = Map<string, HTMLImageElement | null>

const BADGE_HEIGHT = 66
export const BADGE_STEP = BADGE_HEIGHT + 14

/** The drawing steps every share image is made of. Text is placed by its top edge and centred on `x` unless it says
 * otherwise. */
export class SharePen {
  readonly ctx: CanvasRenderingContext2D
  private readonly images: Images

  constructor(ctx: CanvasRenderingContext2D, images: Images) {
    this.ctx = ctx
    this.images = images
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#ffffff'
  }

  /** Runs [draw] and then puts every canvas setting back. */
  scoped(draw: () => void) {
    this.ctx.save()
    draw()
    this.ctx.restore()
  }

  width(text: string, font: string): number {
    this.ctx.font = font
    return this.ctx.measureText(text).width
  }

  text(
    text: string,
    x: number,
    y: number,
    font: string,
    { color = '#ffffff', align = 'center' }: { color?: string; align?: CanvasTextAlign } = {},
  ) {
    this.scoped(() => {
      this.ctx.font = font
      this.ctx.fillStyle = color
      this.ctx.textAlign = align
      this.ctx.fillText(text, x, y)
    })
  }

  /** Centred on [y] by the ink of the letters, so a row lines up whichever font or emoji each part uses. */
  middleText(text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign) {
    this.scoped(() => {
      this.ctx.font = font
      this.ctx.fillStyle = color
      this.ctx.textAlign = align
      this.ctx.textBaseline = 'alphabetic'
      const { actualBoundingBoxAscent, actualBoundingBoxDescent } = this.ctx.measureText(
        /\p{L}/u.test(text) ? 'H' : text,
      )
      this.ctx.fillText(text, x, y + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2)
    })
  }

  /** Breaks into as few lines as fit, evenly filled so that no word is left alone on the last one. A line break in the
   * text is kept. */
  wrap(text: string, font: string, maxWidth: number, maxLines = Infinity): string[] {
    if (text.includes('\n')) return text.split('\n').flatMap((line) => this.wrap(line, font, maxWidth, maxLines))
    const lines = this.breakLines(text, font, maxWidth, maxLines)
    if (lines.length < 2 || lines.length > 6) return lines
    let low = maxWidth / 2
    let high = maxWidth
    while (high - low > 8) {
      const middle = (low + high) / 2
      const attempt = this.breakLines(text, font, middle, Infinity)
      const fits = attempt.length <= lines.length && attempt.every((line) => this.width(line, font) <= middle)
      if (fits) high = middle
      else low = middle
    }
    return this.breakLines(text, font, high, maxLines)
  }

  private breakLines(text: string, font: string, maxWidth: number, maxLines: number): string[] {
    this.ctx.font = font
    const fits = (line: string) => this.ctx.measureText(line).width <= maxWidth
    const lines: string[] = []
    let line = ''
    for (const word of text.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (line && !fits(candidate)) {
        lines.push(line)
        line = word
      } else {
        line = candidate
      }
    }
    if (line) lines.push(line)
    if (lines.length <= maxLines) return lines
    let last = `${lines[maxLines - 1]}…`
    while (last.length > 2 && !fits(last)) last = `${last.slice(0, -2).trimEnd()}…`
    return [...lines.slice(0, maxLines - 1), last]
  }

  lines(lines: string[], x: number, top: number, font: string, lineHeight: number, color?: string): number {
    lines.forEach((line, index) => this.text(line, x, top + index * lineHeight, font, { color }))
    return top + lines.length * lineHeight
  }

  panel(x: number, y: number, w: number, h: number, radius: number, color: string) {
    this.scoped(() => {
      this.ctx.fillStyle = color
      roundedRect(this.ctx, x, y, w, h, Math.min(radius, w / 2, h / 2))
      this.ctx.fill()
    })
  }

  outline(x: number, y: number, size: number, radius: number, color: string, lineWidth: number) {
    this.scoped(() => {
      this.ctx.strokeStyle = color
      this.ctx.lineWidth = lineWidth
      roundedRect(this.ctx, x, y, size, size, Math.min(radius, size / 2))
      this.ctx.stroke()
    })
  }

  badges(options: (RatingOption | undefined)[], centerX: number, top: number, maxWidth: number) {
    options
      .filter((option) => option !== undefined)
      .forEach((option, index) => {
        const text = `${option.emoji ?? ''} ${option.label}`.trim()
        const size = Math.min(36, (36 * (maxWidth - 56)) / this.width(text, body(36, 700)))
        const width = this.width(text, body(size, 700)) + 56
        const y = top + index * BADGE_STEP
        this.panel(centerX - width / 2, y, width, BADGE_HEIGHT, BADGE_HEIGHT / 2, option.color)
        this.middleText(text, centerX, y + BADGE_HEIGHT / 2, body(size, 700), contrastTextColor(option.color), 'center')
      })
  }

  /** Placed by its centre, turned by [tilt] degrees. */
  emoji(emoji: string, x: number, y: number, size: number, tilt: number, opacity: number) {
    this.scoped(() => {
      this.ctx.globalAlpha = opacity
      this.ctx.translate(x, y)
      this.ctx.rotate((tilt * Math.PI) / 180)
      this.middleText(emoji, 0, 0, body(size), '#ffffff', 'center')
    })
  }

  person(person: StoryPerson, x: number, y: number, radius: number, border = person.color) {
    this.panel(x - radius - 10, y - radius - 10, radius * 2 + 20, radius * 2 + 20, radius + 10, border)
    const photo = person.photoUrl && this.images.get(person.photoUrl)
    if (photo) drawPoster(this.ctx, photo, x - radius, y - radius, radius * 2, radius * 2, radius)
    else {
      this.panel(x - radius, y - radius, radius * 2, radius * 2, radius, person.color)
      this.middleText(initials(person.name), x, y, display(radius * 0.8), DARK, 'center')
    }
  }

  /** A film without a poster gets a plain card with its title. */
  poster(movie: StoryMovie, x: number, y: number, width: number) {
    const height = width * 1.5
    const radius = Math.min(18, width / 11)
    this.scoped(() => {
      this.ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
      this.ctx.shadowBlur = 40
      this.ctx.shadowOffsetY = 12
      this.panel(x, y, width, height, radius, '#2a2540')
    })
    const image = movie.posterUrl && this.images.get(movie.posterUrl)
    if (image) {
      drawPoster(this.ctx, image, x, y, width, height, radius)
      return
    }
    const size = Math.max(22, width / 11)
    const lines = this.wrap(movie.title, body(size), width - 30, 6)
    this.lines(lines, x + width / 2, y + (height - lines.length * size * 1.25) / 2, body(size), size * 1.25)
  }

  /** A large numeral with a dark edge, readable on top of any poster. Placed by its centre and bottom. */
  numeral(value: number, x: number, bottom: number, size: number, color: string) {
    this.scoped(() => {
      this.ctx.font = display(size)
      this.ctx.textBaseline = 'alphabetic'
      this.ctx.lineJoin = 'round'
      this.ctx.lineWidth = size * 0.16
      this.ctx.strokeStyle = DARK
      this.ctx.strokeText(String(value), x, bottom)
      this.ctx.fillStyle = color
      this.ctx.fillText(String(value), x, bottom)
    })
  }
}
