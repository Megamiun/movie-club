import type { WrappedStats } from '../../api/types'

export type Moods = NonNullable<WrappedStats['moods']>

export const MOOD_WIDTH = 100
export const MOOD_HEIGHT = 46

/** The mood curve in its own 100x46 space, as an SVG path that both the slide and the canvas can draw. */
export function moodLine({ months }: Moods) {
  const scores = months.map((mood) => mood.averageScore)
  const low = Math.min(...scores)
  const spread = Math.max(...scores) - low || 1
  const points = months.map((mood) => ({
    ...mood,
    x: ((mood.month - 0.5) / 12) * MOOD_WIDTH,
    y: MOOD_HEIGHT - 5 - ((mood.averageScore - low) / spread) * (MOOD_HEIGHT - 10),
  }))
  const path = points
    .map((point, index) => {
      if (index === 0) return `M${point.x},${point.y}`
      const before = points[index - 1]
      const middle = (before.x + point.x) / 2
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join(' ')
  return {
    points,
    path,
    best: points.reduce((a, b) => (b.averageScore > a.averageScore ? b : a)),
    worst: points.reduce((a, b) => (b.averageScore < a.averageScore ? b : a)),
  }
}
