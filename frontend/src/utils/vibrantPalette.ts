/** Vibrant categorical + sequential palette for the dashboard's charts -- deliberately distinct from the rest of
 * the app's desaturated `pastelColor.ts` convention. Values and ordering come from the `dataviz` skill's validated
 * reference palette (CVD/contrast-checked); swap every value together, never just one. */

interface ColorStep {
  light: string
  dark: string
}

/** Fixed order, never cycled -- a 13th category folds into "Other" ([OTHER_COLOR]) rather than reusing a hue. */
const CATEGORICAL_PALETTE: ColorStep[] = [
  { light: '#2a78d6', dark: '#3987e5' }, // blue
  { light: '#eb6834', dark: '#d95926' }, // orange
  { light: '#1baf7a', dark: '#199e70' }, // aqua
  { light: '#eda100', dark: '#c98500' }, // yellow
  { light: '#e87ba4', dark: '#d55181' }, // magenta
  { light: '#008300', dark: '#008300' }, // green
  { light: '#4a3aa7', dark: '#9085e9' }, // violet
  { light: '#e34948', dark: '#e66767' }, // red
  { light: '#7f4f24', dark: '#b9834f' }, // brown
  { light: '#6aa300', dark: '#8cc63f' }, // lime
  { light: '#4f6d8a', dark: '#7d9bbb' }, // slate
  { light: '#0f5f6e', dark: '#3f94a3' }, // teal
]

/** Muted, outside the categorical hue set -- for a folded "Other" bucket and "no data" buckets like "Not rated". */
export const OTHER_COLOR: ColorStep = { light: '#898781', dark: '#898781' }

export const MAX_CATEGORICAL_SERIES = CATEGORICAL_PALETTE.length

/** Sequential single-hue ramp for magnitude encodings, e.g. the world map choropleth's heat scale. */
const SEQUENTIAL_BLUE_STEPS = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b']

export function categoricalColor(index: number, mode: 'light' | 'dark'): string {
  return (CATEGORICAL_PALETTE[index] ?? OTHER_COLOR)[mode]
}

/** [fraction] is this value's position between the period's own min and max -- relative to the data, not a
 * fixed absolute scale. The ramp runs dark-to-light in dark mode so the highest values stay the brightest against
 * the background. */
export function sequentialColor(fraction: number, mode: 'light' | 'dark'): string {
  const clamped = Math.min(1, Math.max(0, fraction))
  const steps = mode === 'dark' ? [...SEQUENTIAL_BLUE_STEPS].reverse() : SEQUENTIAL_BLUE_STEPS
  const index = Math.round(clamped * (steps.length - 1))
  return steps[index]
}
