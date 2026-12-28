const MAX_CARDS = 12
/** The space each card gets, compared with the one in front of it. */
const SPACE_RATIO = 0.8
/** Between a card and the edge of the stage, enough for its tilt. */
const MARGIN = 3.5
/** From this many cards on, the back of the stack goes past the left edge. The favourite never leaves the stage. */
const MIN_TO_BLEED = 6
const BLEED = 6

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
  /** Where each card lies, from 0 at the left end to 1 at the right. The favourite comes first: it is the top of the deck,
   * so it lands last, at the right end. */
  positions: number[]
  poseAt: (position: number) => SpreadPose
}

/** A director's films spread like a deck of cards, for the slide and its share image: each one right after the previous,
 * and over it. The favourites show the most, with less and less of each card further back. */
export function directorSpread(count: number): Spread {
  const cards = Math.min(count, MAX_CARDS)
  const width = 46 - cards * 0.8
  const leftMargin = cards >= MIN_TO_BLEED ? -BLEED : MARGIN
  const room = 100 - leftMargin - MARGIN - width
  // Never far enough apart to leave more than a small gap between two cards.
  const span = Math.min(room, (cards - 1) * width * 1.06)
  const middle = span < room ? 0 : (leftMargin - MARGIN) / 2
  const tilt = Math.min(5, cards * 1.25)
  const spaceBehind = (index: number) => (1 - SPACE_RATIO ** index) / (1 - SPACE_RATIO ** (cards - 1))
  return {
    width,
    height: width * 1.5,
    positions: Array.from({ length: cards }, (_, index) => 1 - spaceBehind(index)),
    poseAt: (position) => {
      const side = position * 2 - 1
      return { x: middle + (side * span) / 2, y: side * side * tilt * 0.5, tilt: side * tilt }
    },
  }
}
