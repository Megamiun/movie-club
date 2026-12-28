/** The line that splits the stage in two, in its 100x178 space. */
export const CRACK = 'M52,-2 L46,18 L57,34 L43,52 L58,70 L44,90 L56,110 L45,130 L55,150 L48,182'

/** How visible the crack is on the way down, with [at] from 0 to 1. It starts under the title, and stops above the closing
 * line when there is one, so it never strikes through text. */
export function crackFade(hasClosingLine: boolean): { at: number; opacity: number }[] {
  const start = [
    { at: 0.22, opacity: 0 },
    { at: 0.32, opacity: 1 },
  ]
  if (!hasClosingLine) return start
  return [...start, { at: 0.7, opacity: 1 }, { at: 0.81, opacity: 0 }]
}
