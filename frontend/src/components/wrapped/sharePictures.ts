import { directorSpread } from './directorSpread'
import { contrastTextColor } from '../../utils/color'
import type { ColoredGenre } from './genreColor'
import { stopLabel, stopY, TIMELINE, timelineHeight } from './eraTimeline'
import { MOOD_WIDTH, moodLine } from './moodLine'
import { BADGE_STEP, body, CENTER, display, INNER, SOFT, WIDTH, type SharePen } from './sharePen'
import { picture as sizedPicture, type BlockOf, type SizedBlock } from './sizedBlock'
import { STREAK, streakRows } from './posterGrid'
import { monthName } from './units'

/** Pixels in one of the stage units the slides are laid out in. */
const UNIT = WIDTH / 100
const radians = (degrees: number) => (degrees * Math.PI) / 180

const picture = (pen: SharePen, height: number, draw: () => void) => sizedPicture(pen, CENTER, height, draw)

export function verdictsBlock(pen: SharePen, { films }: BlockOf<'verdicts'>): SizedBlock {
  const posterWidth = 340
  const rowHeight = posterWidth * 1.5
  const gap = 56
  const textWidth = 460
  const height = films.length * rowHeight + (films.length - 1) * gap

  return picture(pen, height, () =>
    films.forEach((film, index) => {
      const side = index % 2 === 0 ? 1 : -1
      const top = index * (rowHeight + gap)
      const posterX = side === 1 ? -INNER / 2 : INNER / 2 - posterWidth
      const textX = side * (INNER / 2 - textWidth / 2)
      const title = pen.wrap(film.movie.title, body(46, 800), textWidth, 2)
      const badgeRows = film.badges?.filter(Boolean).length ?? 0
      pen.poster(film.movie, posterX, top, posterWidth)
      let y = top + (rowHeight - (56 + title.length * 58 + 146 + badgeRows * BADGE_STEP)) / 2
      pen.text(film.eyebrow, textX, y, body(36, 500), { color: SOFT })
      y = pen.lines(title, textX, y + 56, body(46, 800), 58)
      pen.text(film.figure ?? '', textX, y + 14, display(80))
      pen.badges(film.badges ?? [], textX, y + 146, textWidth)
    }),
  )
}

export function moodBlock(pen: SharePen, { moods, color }: BlockOf<'mood'>): SizedBlock {
  const { points, path, best, worst } = moodLine(moods)
  const scale = INNER / MOOD_WIDTH
  return picture(pen, 470, () => {
    const { ctx } = pen
    pen.scoped(() => {
      ctx.translate(-INNER / 2, 0)
      ctx.scale(scale, scale)
      ctx.strokeStyle = color
      ctx.lineWidth = 1.6
      ctx.lineCap = 'round'
      ctx.stroke(new Path2D(path))
      for (const point of points) {
        ctx.fillStyle = point === worst ? '#ffffff' : color
        ctx.beginPath()
        ctx.arc(point.x, point.y, point === best ? 3.4 : point === worst ? 2.4 : 1.3, 0, Math.PI * 2)
        ctx.fill()
        if (point === best) {
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }
    })
    for (let month = 1; month <= 12; month++) {
      const isEdge = month === best.month || month === worst.month
      const x = ((month - 0.5) / 12) * INNER - INNER / 2
      pen.text(monthName(month)[0], x, 420, body(36, isEdge ? 800 : 500), { color: isEdge ? '#ffffff' : SOFT })
    }
  })
}

export function streakBlock(pen: SharePen, { streak }: BlockOf<'streak'>): SizedBlock {
  const { rows, posterWidth, height } = streakRows(streak.movies)
  const width = posterWidth * UNIT
  const gap = STREAK.gap * UNIT
  const title = 140
  return picture(pen, title + height * UNIT, () => {
    pen.text(streak.lead, 0, 0, body(38, 500), { color: SOFT })
    pen.text(streak.text, 0, 48, body(54, 800))
    rows.forEach((row, index) => {
      const left = -(row.length * width + (row.length - 1) * gap) / 2
      row.forEach((movie, column) =>
        pen.poster(movie, left + column * (width + gap), title + index * (width * 1.5 + gap), width),
      )
    })
  })
}

/** The signature genre on top, the member's other favourites below it. */
export function bubblesBlock(pen: SharePen, { signature, others }: BlockOf<'bubbles'>): SizedBlock {
  const max = Math.max(1, ...others.map((genre) => genre.count))
  const size = (count: number) => 150 + 145 * Math.sqrt(count / max)
  const rows = [others.slice(0, 3), others.slice(3)].filter((row) => row.length > 0)
  const rowHeights = rows.map((row) => Math.max(...row.map((genre) => size(genre.count))))
  const main = 420
  const gap = 24
  const height = main + rowHeights.reduce((sum, row) => sum + row + gap, 0)

  const bubble = ({ name, count, fill, text }: ColoredGenre, x: number, y: number, diameter: number) => {
    const labelSize = Math.min(
      diameter * 0.13,
      (diameter * 0.13 * diameter * 0.8) / pen.width(name, body(diameter * 0.13, 700)),
    )
    pen.panel(x - diameter / 2, y - diameter / 2, diameter, diameter, diameter / 2, fill)
    pen.middleText(String(count), x, y - diameter * 0.08, display(diameter * 0.36), text, 'center')
    pen.middleText(name, x, y + diameter * 0.24, body(labelSize, 700), text, 'center')
  }

  return picture(pen, height, () => {
    bubble(signature, 0, main / 2, main)
    let top = main + gap
    rows.forEach((row, index) => {
      const width = row.reduce((sum, genre) => sum + size(genre.count), 0) + gap * (row.length - 1)
      let x = -width / 2
      for (const genre of row) {
        const diameter = size(genre.count)
        const y = top + rowHeights[index] / 2
        bubble(genre, x + diameter / 2, y, diameter)
        x += diameter + gap
      }
      top += rowHeights[index] + gap
    })
  })
}

export function timelineBlock(pen: SharePen, { movies }: BlockOf<'timeline'>): SizedBlock {
  const offset = TIMELINE.offset * UNIT
  const posterWidth = TIMELINE.posterWidth * UNIT
  const posterHeight = TIMELINE.posterHeight * UNIT
  const textWidth = TIMELINE.textWidth * UNIT
  const labelFont = body(35, 600)
  return picture(pen, timelineHeight(movies.length) * UNIT, () => {
    const y = (stop: number) => stopY(stop) * UNIT
    pen.panel(-5, y(0), 10, y(movies.length - 1) - y(0), 5, 'rgba(255, 255, 255, 0.4)')
    movies.forEach((movie, index) => {
      const side = index % 2 === 0 ? -1 : 1
      const align = side === 1 ? 'left' : 'right'
      const textX = side * (offset + posterWidth + TIMELINE.textGap * UNIT)
      const label = pen.wrap(stopLabel(index, movies.length), labelFont, textWidth)
      const top = y(index) - (92 + label.length * 42) / 2
      pen.panel(-17, y(index) - 17, 34, 34, 17, '#ffffff')
      pen.poster(movie, side === 1 ? offset : -offset - posterWidth, y(index) - posterHeight / 2, posterWidth)
      pen.middleText(String(movie.year), textX, top + 40, display(86), '#ffffff', align)
      label.forEach((line, row) => pen.middleText(line, textX, top + 114 + row * 42, labelFont, SOFT, align))
    })
  })
}

export function stampsBlock(pen: SharePen, { stamps, color }: BlockOf<'stamps'>): SizedBlock {
  const size = 280
  const gap = 34
  const rows = Math.ceil(stamps.length / 3)
  return picture(pen, rows * size + (rows - 1) * gap, () =>
    stamps.forEach((stamp, index) => {
      const row = Math.floor(index / 3)
      const inRow = Math.min(3, stamps.length - row * 3)
      const x = ((index % 3) - (inRow - 1) / 2) * (size + gap)
      const ink = stamp.isNew ? color : 'rgba(255, 255, 255, 0.85)'
      pen.scoped(() => {
        pen.ctx.translate(x, row * (size + gap) + size / 2)
        pen.ctx.rotate(radians(stamp.tilt))
        for (const inset of [0, 10]) {
          pen.outline(
            -size / 2 + inset,
            -size / 2 + inset,
            size - inset * 2,
            stamp.isRound ? size / 2 : 32 - inset,
            ink,
            4,
          )
        }
        const nameFont = body(stamp.isLong ? 27 : 32, 800)
        const name = pen.wrap(stamp.name.toUpperCase(), nameFont, 220, 2)
        const top = -(100 + name.length * 38 + 40) / 2
        pen.middleText(stamp.flag, 0, top + 46, body(88), '#ffffff', 'center')
        const y = pen.lines(name, 0, top + 100, nameFont, 38, ink)
        pen.text(stamp.note.toUpperCase(), 0, y, body(32, 800), { color: ink })
      })
    }),
  )
}

/** The favourite goes on last, in the middle and on top. */
export function spreadBlock(pen: SharePen, { movies }: BlockOf<'spread'>): SizedBlock {
  const { width, height, positions, poseAt } = directorSpread(movies.length)
  return picture(pen, height * 1.08 * UNIT, () =>
    positions
      .map((position, index) => ({ ...poseAt(position), movie: movies[index] }))
      .toReversed()
      .forEach(({ movie, x, y, tilt }) =>
        pen.scoped(() => {
          pen.ctx.translate(x * UNIT, (y + height / 2) * UNIT)
          pen.ctx.rotate(radians(tilt))
          pen.poster(movie, (-width / 2) * UNIT, (-height / 2) * UNIT, width * UNIT)
        }),
      ),
  )
}

export function splitBlock(pen: SharePen, { movie }: BlockOf<'split'>): SizedBlock {
  const width = 54 * UNIT
  const height = width * 1.5
  return picture(pen, height + 40, () => {
    for (const side of [-1, 1]) {
      pen.scoped(() => {
        pen.ctx.translate(side * 0.09 * width, height / 2 + 20)
        pen.ctx.rotate(radians(side * 4))
        pen.ctx.beginPath()
        pen.ctx.rect(side === -1 ? -width / 2 : 0, -height / 2, width / 2, height)
        pen.ctx.clip()
        pen.poster(movie, -width / 2, -height / 2, width)
      })
    }
  })
}

export function typeCardBlock(pen: SharePen, { person, name, description, stats }: BlockOf<'typeCard'>): SizedBlock {
  const width = 840
  const height = 1240
  const color = contrastTextColor(person.color)
  return picture(pen, height, () => {
    pen.scoped(() => {
      pen.ctx.shadowColor = person.color
      pen.ctx.shadowBlur = 100
      pen.panel(-width / 2, 0, width, height, 56, person.color)
    })
    pen.person(person, 0, 225, 145, color)
    const title = pen.wrap(name.toUpperCase(), display(140), width - 100)
    const text = pen.wrap(description, body(48, 600), width - 140)
    const top = 400 + (height - 400 - 230 - title.length * 160 - text.length * 64) / 2
    const y = pen.lines(title, 0, top - 20, display(140), 160, color)
    pen.lines(text, 0, y + 20, body(48, 600), 64, color)
    stats.forEach(({ figure, label }, index) => {
      const x = (index - (stats.length - 1) / 2) * 240
      pen.text(figure, x, height - 220, display(88), { color })
      pen.text(label, x, height - 106, body(36, 600), { color })
    })
  })
}
