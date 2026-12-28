import { DISPLAY_FONT } from './units'

const LINE_HEIGHT = 1.08
/** The stage without its side margins, and a little less so that rounding never adds a line. */
const WIDTH = 86 * 0.98
const SMALLEST = 3

const canvas = document.createElement('canvas').getContext('2d')!

/** For a font size of 1. */
function measure(text: string): number {
  canvas.font = `100px ${DISPLAY_FONT}`
  return canvas.measureText(text).width / 100
}

/** How many lines [words] take, or undefined when one of them is wider than a line. */
function countLines(words: string[], size: number): number | undefined {
  let count = 1
  let line = ''
  for (const word of words) {
    if (measure(word) * size > WIDTH) return undefined
    const longer = line ? `${line} ${word}` : word
    if (measure(longer) * size > WIDTH) {
      count++
      line = word
    } else {
      line = longer
    }
  }
  return count
}

/** The largest size, up to [size], at which a headline from the data fits in [height], on one line or more. The height is
 * the same for every text, so the picture below a headline never changes size with it. All in stage units. */
export function fitHeadline(text: string, size: number): { size: number; height: number; isOneLine: boolean } {
  const height = size * 1.4
  const words = text.toUpperCase().split(/\s+/)
  let fitted = size
  let lines = countLines(words, fitted)
  while (fitted > SMALLEST && (lines === undefined || lines * fitted * LINE_HEIGHT > height)) {
    fitted -= 0.25
    lines = countLines(words, fitted)
  }
  return { size: fitted, height, isOneLine: lines === 1 }
}
