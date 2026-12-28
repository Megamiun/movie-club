/** Scenes are laid out on a stage 100 units wide and 178 tall (9:16). A unit follows whichever side is tighter, so a
 * short phone shrinks the scene instead of clipping it. Needs an ancestor with `container-type: size`. */
export function u(units: number): string {
  return `min(${units}cqw, ${units * 0.5625}cqh)`
}

export const DISPLAY_FONT = '"Anton", "Impact", "Haettenschweiler", "Arial Narrow Bold", sans-serif'

const TMDB_SIZE = /\/t\/p\/w\d+\//

/** Stored poster URLs are full-size; a wall of those would be tens of megabytes on a phone. */
export function posterAt(url: string, width: 185 | 342 | 500): string {
  return url.replace(TMDB_SIZE, `/t/p/w${width}/`)
}

export function monthName(month: number): string {
  return new Date(2000, month - 1, 1).toLocaleDateString('en', { month: 'long' })
}
