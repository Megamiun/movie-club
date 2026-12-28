export interface BurstPiece {
  emoji: string
  /** Where the piece leaves the poster, from its centre, in the units the poster was given in. */
  edgeX: number
  edgeY: number
  /** Unit vector pointing away from the poster. */
  directionX: number
  directionY: number
  /** 0 to 1: how far it flies and how large it is, compared with the others. */
  reach: number
  scale: number
  tilt: number
}

export const BURST_OPACITY = 0.75

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Emojis flying out of a poster in every direction, the same way every time. Shared by the slide and its share image. */
export function emojiBurst(emojis: string[], count: number, posterWidth: number): BurstPiece[] {
  if (emojis.length === 0) return []
  return Array.from({ length: count }, (_, index) => {
    const angle = index * GOLDEN_ANGLE
    const directionX = Math.cos(angle)
    const directionY = Math.sin(angle)
    const edge = Math.min(posterWidth / 2 / Math.abs(directionX), (posterWidth * 0.75) / Math.abs(directionY))
    return {
      emoji: emojis[index % emojis.length],
      edgeX: directionX * edge,
      edgeY: directionY * edge,
      directionX,
      directionY,
      reach: ((index * 37) % 100) / 100,
      scale: ((index * 61) % 100) / 100,
      tilt: ((index * 83) % 80) - 40,
    }
  })
}
