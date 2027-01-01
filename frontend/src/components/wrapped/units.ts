/** Scenes are laid out on a stage 100 units wide and 178 tall (9:16). A unit follows whichever side is tighter, so a
 * short phone shrinks the scene instead of clipping it. Needs an ancestor with `container-type: size`. */
export function u(units: number): string {
  return `min(${units}cqw, ${units * 0.5625}cqh)`
}

export const DISPLAY_FONT = '"Anton", "Impact", "Haettenschweiler", "Arial Narrow Bold", sans-serif'

const TMDB_SIZE = /\/t\/p\/w\d+\//

/** The smallest stored size that stays sharp for a poster [width] times as wide as a full-size image. */
export function posterWidthFor(width: number): 185 | 342 | 500 | 780 {
  const pixels = width * 1080
  if (pixels <= 200) return 185
  if (pixels <= 360) return 342
  return pixels <= 520 ? 500 : 780
}

/** Stored poster URLs are full-size; a wall of those would be tens of megabytes on a phone. */
export function posterAt(url: string, width: 185 | 342 | 500 | 780): string {
  return url.replace(TMDB_SIZE, `/t/p/w${width}/`)
}

export function monthName(month: number): string {
  return new Date(2000, month - 1, 1).toLocaleDateString('en', { month: 'long' })
}
