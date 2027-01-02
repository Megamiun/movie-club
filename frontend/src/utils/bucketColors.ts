import type { Bucket } from '../api/types'
import { mergeChooserCounts } from './chooserCounts'
import { MAX_CATEGORICAL_SERIES } from './vibrantPalette'

export const OTHER_LABEL = 'Other'

/** Folds anything past the palette's size into one "Other" bucket (merged counts and movie lists) rather than
 * generating further hues -- mainly matters for genres, which can have many distinct values. */
export function foldToOther(buckets: Bucket[]): Bucket[] {
  if (buckets.length <= MAX_CATEGORICAL_SERIES + 1) return buckets
  const rest = buckets.slice(MAX_CATEGORICAL_SERIES)
  return [
    ...buckets.slice(0, MAX_CATEGORICAL_SERIES),
    {
      label: OTHER_LABEL,
      count: rest.reduce((sum, b) => sum + b.count, 0),
      movies: rest.flatMap((b) => b.movies),
      chooserCounts: mergeChooserCounts(rest.map((b) => b.chooserCounts)),
    },
  ]
}

/** Palette index per label, in order. Labels in `reserved` keep theirs, and the others take what's left. */
export function assignColorIndexes(labels: string[], reserved: Map<string, number> = new Map()): Map<string, number> {
  const taken = new Set(labels.map((label) => reserved.get(label)))
  const free = Array.from({ length: MAX_CATEGORICAL_SERIES }, (_, index) => index).filter((index) => !taken.has(index))
  const entries = labels.map((label) => [label, reserved.get(label) ?? free.shift()] as const)
  return new Map(entries.flatMap(([label, index]) => (index === undefined ? [] : [[label, index] as const])))
}
