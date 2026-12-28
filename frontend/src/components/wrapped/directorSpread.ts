/** This many cards fill the stage and lie entirely on it. With more films, the left edge of the stage cuts what shows of the
 * next card in half, and the deck goes on behind it. */
const FULL_CARDS = 5
/** The space each card gets, compared with the one in front of it. */
const SPACE_RATIO = 0.8
/** Beside a full spread: only as much as the tilt takes, so that the corner of a card touches the edge of the stage. */
const MARGIN = 2.3
/** Extra space on both sides for each card missing from a full spread, so that a few films don't fill the stage. */
const MARGIN_PER_MISSING_CARD = 4

export interface SpreadPose {
  /** From the centre of the picture, in stage units (see `u`). */
  x: number
  y: number
  /** Degrees. */
  tilt: number
}

export interface Spread {
  /** Of one card. */
  width: number
  height: number
  /** Where each card lies, from 0 at the left of the stage to 1 at the right, and below 0 past the left edge. The favourite
   * comes first: it is the top of the deck, so it lands last, at the right end. */
  positions: number[]
  poseAt: (position: number) => SpreadPose
}

/** A director's films spread like a deck of cards, for the slide and its share image: each one right after the previous,
 * and over it. The favourites show the most, with less and less of each card further back. */
export function directorSpread(count: number): Spread {
  const isCut = count > FULL_CARDS
  const front = isCut ? FULL_CARDS + 1 : count
  const missing = Math.max(0, FULL_CARDS - count)
  const width = 40 - missing * 2
  const tilt = Math.min(5, count * 1.25)
  const margin = MARGIN + missing * MARGIN_PER_MISSING_CARD
  const spaceBehind = (index: number) => (1 - SPACE_RATIO ** index) / (1 - SPACE_RATIO ** (front - 1))
  const lastSpace = 1 - spaceBehind(front - 2)
  const room = isCut ? (100 - margin - width) / (1 - lastSpace / 2) : 100 - margin * 2 - width
  // Two cards tilt away from each other, so they need this much overlap for their tops to meet as well.
  const span = Math.min(room, (front - 1) * width * 0.85)
  const middle = isCut ? 50 - margin - width / 2 - span / 2 : 0
  return {
    width,
    height: width * 1.5,
    positions: Array.from({ length: count }, (_, index) => 1 - spaceBehind(index)),
    poseAt: (position) => {
      const side = position * 2 - 1
      return { x: middle + (side * span) / 2, y: side * side * tilt * 0.5, tilt: side * tilt }
    },
  }
}
