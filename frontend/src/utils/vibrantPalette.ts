/** Vibrant/modern categorical + sequential palette for the dashboard's charts (issue AC: "paleta de cores alegres,
 * vibrantes e atuais, evitando estilos datados ou sóbrios") -- deliberately distinct from the rest of the app's
 * desaturated `pastelColor.ts` convention, since that's the opposite of what these charts ask for. Values and slot
 * ordering come straight from the `dataviz` skill's validated reference palette (`node validate_palette.js` passes
 * all CVD/contrast checks for this exact 8-hex sequence in this exact order) -- a fixed, never-cycled order; swap
 * every value together if this ever needs to target a different brand, never just one. */

export interface ColorStep {
  light: string
  dark: string
}

/** One role per slot, in a fixed order -- never cycle past index 7 for an adjacent-layout chart (bar/column); a
 * 9th category must fold into "Other" (see [OTHER_COLOR]) rather than reuse or generate a new hue. */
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

/** Muted, deliberately outside the categorical hue set -- for a folded "Other" bucket and for "Not rated"/"No
 * reaction"/"No IMDb rating" buckets, which represent an absence of data rather than a real category. */
export const OTHER_COLOR: ColorStep = { light: '#898781', dark: '#898781' }

export const MAX_CATEGORICAL_SERIES = CATEGORICAL_PALETTE.length

/** Sequential single-hue ramp (blue, light -> dark) for magnitude encodings -- the world map choropleth's "how
 * many movies from this country" heat scale, never used for identity/categorical data. */
export const SEQUENTIAL_BLUE_STEPS = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b']

export function categoricalColor(index: number, mode: 'light' | 'dark'): string {
  return (CATEGORICAL_PALETTE[index] ?? OTHER_COLOR)[mode]
}

/** [fraction] is this value's position between the period's own min and max (0 = lowest, 1 = highest) -- a
 * sequential ramp is always relative to the data at hand, never to a fixed absolute scale. */
export function sequentialColor(fraction: number): string {
  const clamped = Math.min(1, Math.max(0, fraction))
  const index = Math.round(clamped * (SEQUENTIAL_BLUE_STEPS.length - 1))
  return SEQUENTIAL_BLUE_STEPS[index]
}
