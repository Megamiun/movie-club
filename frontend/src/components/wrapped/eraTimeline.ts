/** Stage units (see `u`), shared by the slide and its share image. Each stop has its poster next to the line and its year
 * outside that, on alternating sides, so posters can be taller than the distance between stops. */
export const TIMELINE = { step: 18, posterWidth: 23, posterHeight: 34.5, offset: 3, textGap: 2, textWidth: 15 }

const LABELS = ['Oldest', 'First quarter', 'Halfway', 'Third quarter', 'Newest']

export const timelineHeight = (stops: number) => (stops - 1) * TIMELINE.step + TIMELINE.posterHeight

/** The distance from the top of the timeline to the middle of a stop. */
export const stopY = (stop: number) => TIMELINE.posterHeight / 2 + stop * TIMELINE.step

export function stopLabel(index: number, count: number): string {
  if (count === LABELS.length) return LABELS[index]
  if (index === 0) return 'Oldest'
  return index === count - 1 ? 'Newest' : ''
}
