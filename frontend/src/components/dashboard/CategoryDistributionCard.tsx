import { Paper, Stack, Typography } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import type { Bucket } from '../../api/types'
import { categoricalColor, MAX_CATEGORICAL_SERIES, OTHER_COLOR } from '../../utils/vibrantPalette'
import { BucketBarChart } from './BucketBarChart'
import { EmptyState } from './EmptyState'

interface Props {
  title: string
  buckets: Bucket[]
  /** Labels rendered in a neutral color and excluded from the percentage base -- e.g. "Not rated"/"No reaction"/
   * "No IMDb rating", which represent an absence of data rather than a real category. */
  mutedLabels?: string[]
  emptyMessage: string
}

/** A 9th real category is never a generated hue -- fold anything past the palette's size into one "Other" bucket
 * (merging counts and drill-down movie lists) instead. Mainly matters for genre/country, which can have many
 * distinct values; quality/sentiment/IMDb bands never come close to this limit. */
function foldToOther(buckets: Bucket[], max: number): Bucket[] {
  if (buckets.length <= max) return buckets
  const kept = buckets.slice(0, max - 1)
  const rest = buckets.slice(max - 1)
  const other: Bucket = { label: 'Other', count: rest.reduce((sum, b) => sum + b.count, 0), movies: rest.flatMap((b) => b.movies) }
  return [...kept, other]
}

/** The shared card used as-is for #7 (quality) and #8 (sentiment) -- literally the same component, fed that
 * scale's own options -- and for #4 (genre) and #9 (IMDb bands). */
export function CategoryDistributionCard({ title, buckets, mutedLabels = [], emptyMessage }: Props) {
  const { mode } = useColorScheme()
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'

  if (buckets.length === 0 || buckets.every((bucket) => bucket.count === 0)) {
    return (
      <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
        <Typography variant="h6" gutterBottom>
          {title}
        </Typography>
        <EmptyState message={emptyMessage} />
      </Paper>
    )
  }

  const real = buckets.filter((bucket) => !mutedLabels.includes(bucket.label))
  const muted = buckets.filter((bucket) => mutedLabels.includes(bucket.label))
  const folded = foldToOther(real, MAX_CATEGORICAL_SERIES)
  const ratedTotal = real.reduce((sum, bucket) => sum + bucket.count, 0)
  const displayBuckets = [...folded, ...muted]
  const neutralLabels = new Set([...mutedLabels, 'Other'])

  const colorByLabel = new Map<string, string>()
  let paletteIndex = 0
  for (const bucket of displayBuckets) {
    colorByLabel.set(
      bucket.label,
      neutralLabels.has(bucket.label) ? OTHER_COLOR[resolvedMode] : categoricalColor(paletteIndex++, resolvedMode),
    )
  }
  const colorOf = (bucket: Bucket) => colorByLabel.get(bucket.label) ?? OTHER_COLOR[resolvedMode]

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="h6" gutterBottom>
        {title}
      </Typography>
      <BucketBarChart buckets={displayBuckets} colorOf={colorOf} totalForPercent={ratedTotal} />
      {muted.length > 0 && (
        <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
          {muted.map((bucket) => (
            <Typography key={bucket.label} variant="caption" color="text.secondary">
              {bucket.label}: {bucket.count}
            </Typography>
          ))}
        </Stack>
      )}
    </Paper>
  )
}
