/** Vibrant categorical + sequential palette for the dashboard's charts -- deliberately distinct from the rest of
 * the app's desaturated `pastelColor.ts` convention. Values and ordering come from the `dataviz` skill's validated
 * reference palette (CVD/contrast-checked); swap every value together, never just one. */

export interface ColorStep {
  light: string
  dark: string
}

/** Fixed order, never cycled -- a 9th category folds into "Other" ([OTHER_COLOR]) rather than reusing a hue. */
export const CATEGORICAL_PALETTE: ColorStep[] = [
  { light: '#2a78d6', dark: '#3987e5' }, // blue
  { light: '#eb6834', dark: '#d95926' }, // orange
  { light: '#1baf7a', dark: '#199e70' }, // aqua
  { light: '#eda100', dark: '#c98500' }, // yellow
  { light: '#e87ba4', dark: '#d55181' }, // magenta
  { light: '#008300', dark: '#008300' }, // green
  { light: '#4a3aa7', dark: '#9085e9' }, // violet
  { light: '#e34948', dark: '#e66767' }, // red
]

/** Muted, outside the categorical hue set -- for a folded "Other" bucket and "no data" buckets like "Not rated". */
export const OTHER_COLOR: ColorStep = { light: '#898781', dark: '#898781' }

export const MAX_CATEGORICAL_SERIES = CATEGORICAL_PALETTE.length

/** Sequential single-hue ramp for magnitude encodings, e.g. the world map choropleth's heat scale. */
export const SEQUENTIAL_BLUE_STEPS = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b']

export function categoricalColor(index: number, mode: 'light' | 'dark'): string {
  return (CATEGORICAL_PALETTE[index] ?? OTHER_COLOR)[mode]
}

/** [fraction] is this value's position between the period's own min and max -- relative to the data, not a
 * fixed absolute scale. */
export function sequentialColor(fraction: number): string {
  const clamped = Math.min(1, Math.max(0, fraction))
  const index = Math.round(clamped * (SEQUENTIAL_BLUE_STEPS.length - 1))
  return SEQUENTIAL_BLUE_STEPS[index]
}
