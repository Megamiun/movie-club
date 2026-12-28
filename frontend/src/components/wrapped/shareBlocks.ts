import { drawEmojiBadges } from '../../utils/canvas'
import type { ShareBlock } from './shareCard'
import { BURST_OPACITY, emojiBurst } from './emojiBurst'
import {
  BADGE_STEP,
  body,
  CENTER,
  display,
  INNER,
  NUMERAL_OVERLAP,
  PADDING,
  RATING_BADGE,
  SOFT,
  WIDTH,
  type SharePen,
} from './sharePen'
import {
  bubblesBlock,
  spreadBlock,
  moodBlock,
  splitBlock,
  stampsBlock,
  streakBlock,
  timelineBlock,
  typeCardBlock,
  verdictsBlock,
} from './sharePictures'
import { fixed, type BlockOf, type SizedBlock } from './sizedBlock'

const MAX_POSTER_WIDTH = 520

const columnCenter = (index: number, count: number, width = INNER) =>
  CENTER - width / 2 + ((index + 0.5) * width) / count

export function sizeBlock(pen: SharePen, block: ShareBlock): SizedBlock {
  switch (block.kind) {
    case 'posters':
      return postersBlock(pen, block)
    case 'films':
      return filmsBlock(pen, block)
    case 'sides':
      return sidesBlock(pen, block)
    case 'stats':
      return statsBlock(pen, block)
    case 'bars':
      return barsBlock(pen, block)
    case 'text':
      return textBlock(pen, block)
    case 'ranking':
      return rankingBlock(pen, block)
    case 'unranked':
      return unrankedBlock(pen, block)
    case 'verdicts':
      return verdictsBlock(pen, block)
    case 'mood':
      return moodBlock(pen, block)
    case 'streak':
      return streakBlock(pen, block)
    case 'bubbles':
      return bubblesBlock(pen, block)
    case 'timeline':
      return timelineBlock(pen, block)
    case 'stamps':
      return stampsBlock(pen, block)
    case 'spread':
      return spreadBlock(pen, block)
    case 'split':
      return splitBlock(pen, block)
    case 'typeCard':
      return typeCardBlock(pen, block)
  }
}

function postersBlock(pen: SharePen, { movies }: BlockOf<'posters'>): SizedBlock {
  const count = movies.length
  const columns = count <= 3 ? count : count === 4 ? 2 : 3
  const rows = Math.ceil(count / columns)
  const gap = 32
  const widest = Math.min((INNER - gap * (columns - 1)) / columns, MAX_POSTER_WIDTH)
  return {
    minHeight: rows * 240,
    maxHeight: rows * widest * 1.5 + gap * (rows - 1),
    draw: (top, height) => {
      const width = (height - gap * (rows - 1)) / rows / 1.5
      movies.forEach((movie, index) => {
        const row = Math.floor(index / columns)
        const inRow = Math.min(columns, count - row * columns)
        const left = CENTER - (inRow * width + (inRow - 1) * gap) / 2
        pen.poster(movie, left + (index % columns) * (width + gap), top + row * (width * 1.5 + gap), width)
      })
    },
  }
}

/** Titles always get this many lines, so the posters above them don't change size. */
const TITLE_LINES = 2

function filmsBlock(pen: SharePen, { films }: BlockOf<'films'>): SizedBlock {
  const slot = INNER / films.length
  const textWidth = slot - 40
  const captions = films.map((film) => pen.wrap(film.movie.title, body(40, 800), textWidth, TITLE_LINES))
  const titleLines = Math.max(...captions.map((lines) => lines.length))
  const hasFigure = films.some((film) => film.figure)
  const badgeRows = Math.max(...films.map((film) => film.badges?.filter(Boolean).length ?? 0))
  const caption = 30 + 50 + (hasFigure ? 110 : 0) + TITLE_LINES * 50 + (badgeRows > 0 ? 18 + badgeRows * BADGE_STEP : 0)

  return {
    minHeight: caption + 260,
    maxHeight: caption + Math.min(slot - 60, MAX_POSTER_WIDTH) * 1.5,
    draw: (top, height) => {
      const posterHeight = height - caption
      const width = posterHeight / 1.5
      films.forEach((film, index) => {
        const x = columnCenter(index, films.length)
        pen.poster(film.movie, x - width / 2, top, width)
        let y = top + posterHeight + 30
        pen.text(film.eyebrow, x, y, body(34, 500), { color: SOFT })
        y += 50
        if (hasFigure) {
          pen.text(film.figure ?? '', x, y, display(70))
          y += 110
        }
        pen.lines(captions[index], x, y, body(40, 800), 50)
        pen.badges(film.badges ?? [], x, y + titleLines * 50 + 18, textWidth)
      })
    },
  }
}

function sidesBlock(pen: SharePen, { sides }: BlockOf<'sides'>): SizedBlock {
  const slot = INNER / sides.length
  const labels = sides.map((side) => pen.wrap(side.label, body(38, 700), slot - 40, 2))
  const labelLines = Math.max(...labels.map((lines) => lines.length))
  const hasPeople = sides.some((side) => side.person)
  const hasFigure = sides.some((side) => side.figure)
  const badgeRows = Math.max(...sides.map((side) => side.badges?.filter(Boolean).length ?? 0))
  const height =
    (hasPeople ? 262 : 0) + (hasFigure ? 150 : 0) + labelLines * 50 + (badgeRows > 0 ? 14 + badgeRows * BADGE_STEP : 0)

  return fixed(height, (top) =>
    sides.forEach((side, index) => {
      const x = columnCenter(index, sides.length)
      let y = top
      if (hasPeople) {
        if (side.person && side.share !== undefined) drawRing(pen, side.person.color, side.share, x, y + 112)
        if (side.person) pen.person(side.person, x, y + 112, side.share === undefined ? 100 : 84)
        y += 262
      }
      if (hasFigure) {
        pen.text(side.figure ?? '', x, y, display(110))
        y += 150
      }
      pen.lines(labels[index], x, y, body(38, 700), 50)
      pen.badges(side.badges ?? [], x, y + labelLines * 50 + 14, slot - 30)
    }),
  )
}

function drawRing(pen: SharePen, color: string, share: number, x: number, y: number) {
  pen.scoped(() => {
    const { ctx } = pen
    ctx.lineWidth = 16
    ctx.lineCap = 'round'
    for (const [stroke, part] of [
      ['rgba(255, 255, 255, 0.2)', 1],
      [color, share],
    ] as const) {
      ctx.strokeStyle = stroke
      ctx.beginPath()
      ctx.arc(x, y, 116, -Math.PI / 2, Math.PI * (2 * part - 0.5))
      ctx.stroke()
    }
  })
}

function statsBlock(pen: SharePen, { stats }: BlockOf<'stats'>): SizedBlock {
  const slot = INNER / stats.length - 30
  const widest = Math.max(...stats.map(({ figure }) => pen.width(figure, display(120))))
  const size = Math.min(120, (120 * slot) / widest)
  return fixed(174, (top) =>
    stats.forEach(({ figure, label, color }, index) => {
      const x = columnCenter(index, stats.length)
      pen.text(figure, x, top + 100 - size, display(size), { color })
      pen.text(label, x, top + 122, body(38, 600), { color: SOFT })
    }),
  )
}

function barsBlock(pen: SharePen, { bars }: BlockOf<'bars'>): SizedBlock {
  const labelSize = 42
  const longest = Math.max(...bars.map((bar) => pen.width(bar.label, body(labelSize, 800))))
  const labelWidth = Math.min(longest, 340)
  const font = (weight: number) => body(Math.min(labelSize, (labelSize * labelWidth) / longest), weight)
  const emojiWidth = bars.some((bar) => bar.emoji) ? 82 : 0
  const left = PADDING - 20
  const right = WIDTH - PADDING + 20
  const labelX = left + 28 + emojiWidth
  const barX = labelX + labelWidth + 28
  const countWidth = 128
  const barWidth = right - countWidth - barX
  const max = Math.max(1, ...bars.map((bar) => bar.count))

  return {
    minHeight: bars.length * 76,
    maxHeight: bars.length * 136,
    draw: (top, height) => {
      const step = height / bars.length
      const thickness = Math.min(step * 0.5, 58)
      bars.forEach((bar, index) => {
        const y = top + (index + 0.5) * step
        if (bar.focus) pen.panel(left, y - step * 0.46, right - left, step * 0.92, 28, 'rgba(255, 255, 255, 0.16)')
        const color = bar.focus ? '#ffffff' : SOFT
        if (bar.emoji) pen.middleText(bar.emoji, left + 28 + 27, y, body(46), '#ffffff', 'center')
        pen.middleText(bar.label, labelX, y, font(bar.focus ? 800 : 500), color, 'left')
        pen.panel(barX, y - thickness / 2, barWidth, thickness, 16, 'rgba(255, 255, 255, 0.08)')
        if (bar.count > 0) {
          pen.panel(barX, y - thickness / 2, Math.max(16, (bar.count / max) * barWidth), thickness, 16, bar.color)
        }
        pen.middleText(String(bar.count), right - 28, y, display(bar.focus ? 62 : 46), color, 'right')
      })
    },
  }
}

function textBlock(pen: SharePen, { lead, text, minLines = 0, hidden }: BlockOf<'text'>): SizedBlock {
  const leadLines = lead ? pen.wrap(lead, body(38, 500), INNER) : []
  const font = body(52, 800)
  const lines = pen.wrap(text, font, INNER)
  return fixed(leadLines.length * 52 + Math.max(minLines, lines.length) * 66, (top) => {
    if (hidden) return
    const y = pen.lines(leadLines, CENTER, top, body(38, 500), 52, SOFT)
    pen.lines(lines, CENTER, y + 4, font, 66)
  })
}

function unrankedBlock(pen: SharePen, { color }: BlockOf<'unranked'>): SizedBlock {
  const big = 500
  const small = 180
  const gap = 56
  const blank = (centerX: number, top: number, width: number, ink: string) =>
    pen.scoped(() => {
      const { ctx } = pen
      ctx.strokeStyle = ink
      ctx.lineWidth = 6
      ctx.setLineDash([22, 16])
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
      ctx.beginPath()
      ctx.roundRect(centerX - width / 2, top, width, width * 1.5, 22)
      ctx.fill()
      ctx.stroke()
      pen.middleText('?', centerX, top + width * 0.75, display(width * 0.6), ink, 'center')
    })
  return fixed(big * 1.5 + gap + small * 1.5, (top) => {
    blank(CENTER, top, big, color)
    for (const slot of [-1.5, -0.5, 0.5, 1.5]) {
      blank(CENTER + slot * (small + gap), top + big * 1.5 + gap, small, 'rgba(255, 255, 255, 0.5)')
    }
  })
}

/** How far above its block a ranking's emojis may go, over the lower part of the headline. */
const HEADER_OVERLAP = 150

function rankingBlock(pen: SharePen, { entries, color }: BlockOf<'ranking'>): SizedBlock {
  const [first, ...others] = entries
  const gap = 56
  const rowWidth = INNER + 60
  const smallWidth = Math.min((rowWidth - gap * (others.length - 1)) / Math.max(1, others.length), 210)
  const rowHeight = others.length > 0 ? smallWidth * 1.5 + 60 : 0
  const above = 20
  const below = 50
  return {
    minHeight: 480 + above + below + rowHeight,
    maxHeight: 860 + above + below + rowHeight,
    draw: (top, height) => {
      const bigHeight = height - rowHeight - above - below
      const bigWidth = bigHeight / 1.5
      const bigTop = top + above
      const bigLeft = CENTER - bigWidth / 2
      const numeralSize = bigHeight * 0.42
      const numeralWidth = pen.width(String(first.position), display(numeralSize))
      const numeralX = -bigWidth / 2 + numeralWidth * (NUMERAL_OVERLAP - 0.5)
      pen.scoped(() => {
        pen.ctx.shadowColor = color
        pen.ctx.shadowBlur = 120
        pen.panel(bigLeft, bigTop, bigWidth, bigHeight, 18, color)
      })
      pen.poster(first.movie, bigLeft, bigTop, bigWidth)
      const placed: { x: number; y: number; size: number }[] = []
      for (const piece of emojiBurst(first.emojis, 170, bigWidth)) {
        // Close ones are more common and larger, so the burst thins out away from the poster.
        const distance = 45 + piece.reach ** 1.4 * 330
        const size = 44 - piece.reach * 18 - piece.scale * 6
        const x = piece.edgeX + piece.directionX * distance
        const y = piece.edgeY + piece.directionY * distance
        const isOutside =
          Math.abs(x) > WIDTH / 2 - 30 ||
          y < -bigHeight / 2 - above - HEADER_OVERLAP ||
          y > bigHeight / 2 + below - size / 2
        const isOnNumeral = Math.abs(x - numeralX) < numeralWidth / 2 + 50 && y > bigHeight / 2 - numeralSize - 30
        const isCrowded = placed.some((other) => Math.hypot(other.x - x, other.y - y) < (other.size + size) * 2.3)
        if (isOutside || isOnNumeral || isCrowded) continue
        placed.push({ x, y, size })
        pen.emoji(piece.emoji, CENTER + x, bigTop + bigHeight / 2 + y, size, piece.tilt, BURST_OPACITY)
      }
      pen.numeral(first.position, CENTER + numeralX, bigTop + bigHeight - 10, numeralSize, color)
      const left = CENTER - (others.length * smallWidth + (others.length - 1) * gap) / 2
      others.forEach(({ position, movie, emojis }, index) => {
        const x = left + index * (smallWidth + gap)
        const y = top + height - rowHeight + 20
        pen.poster(movie, x, y, smallWidth)
        drawEmojiBadges(pen.ctx, emojis, x + smallWidth, y, smallWidth * RATING_BADGE)
        pen.numeral(position, x + 12, y + smallWidth * 1.5 - 6, position > 9 ? 76 : 92, '#ffffff')
      })
    },
  }
}
