import { Box, Paper, Stack, Typography } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import type { ReactNode } from 'react'
import type { Bucket } from '../../api/types'
import { mergeChooserCounts, rankBuckets } from '../../utils/chooserCounts'
import { categoricalColor, MAX_CATEGORICAL_SERIES, OTHER_COLOR } from '../../utils/vibrantPalette'
import { BucketBarChart, type ChooserSeries } from './BucketBarChart'
import { EmptyState } from './EmptyState'

interface Props {
  title: string
  buckets: Bucket[]
  /** Labels rendered in a neutral color and excluded from the percentage base -- e.g. "Not rated"/"No reaction"/
   * "No IMDb rating", which represent an absence of data rather than a real category. */
  mutedLabels?: string[]
  /** Club-configured emoji per bucket label, appended to the label in the bars and tooltip. Labels without one render as-is. */
  emojiByLabel?: Record<string, string | null | undefined>
  emptyMessage: string
  selectedChooser?: ChooserSeries
  memberFiltered?: boolean
  /** Re-ranks the buckets by the selected member's own count. For count-ranked distributions only; fixed-order ones
   * (rating options, IMDb bands) keep their order. */
  orderByChooser?: boolean
  footer?: ReactNode
  hideMutedCounts?: boolean
}

/** Folds anything past the palette's size into one "Other" bucket (merged counts and movie lists) rather than
 * generating further hues -- mainly matters for genre/country, which can have many distinct values. */
function foldToOther(buckets: Bucket[], max: number): Bucket[] {
  if (buckets.length <= max) return buckets
  const kept = buckets.slice(0, max - 1)
  const rest = buckets.slice(max - 1)
  const other: Bucket = {
    label: 'Other',
    count: rest.reduce((sum, b) => sum + b.count, 0),
    movies: rest.flatMap((b) => b.movies),
    chooserCounts: mergeChooserCounts(rest.map((b) => b.chooserCounts)),
  }
  return [...kept, other]
}

/** Shared across genre, IMDb-band, and quality/sentiment distributions -- just fed that case's own buckets. */
export function CategoryDistributionCard({
  title,
  buckets,
  mutedLabels = [],
  emojiByLabel = {},
  emptyMessage,
  selectedChooser,
  memberFiltered = false,
  orderByChooser = false,
  footer,
  hideMutedCounts = false,
}: Props) {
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
  const ranked = orderByChooser && selectedChooser ? rankBuckets(real, selectedChooser.memberId) : real
  const folded = foldToOther(ranked, MAX_CATEGORICAL_SERIES + 1)
  const displayBuckets = [...folded, ...muted]
  const neutralLabels = new Set([...mutedLabels, 'Other'])

  const colors: string[] = []
  let paletteIndex = 0
  for (const bucket of displayBuckets) {
    colors.push(
      neutralLabels.has(bucket.label) ? OTHER_COLOR[resolvedMode] : categoricalColor(paletteIndex++, resolvedMode),
    )
  }
  const chartBuckets = displayBuckets.map((bucket) => {
    const emoji = emojiByLabel[bucket.label]
    return emoji ? { ...bucket, label: `${bucket.label} ${emoji}` } : bucket
  })

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="h6" gutterBottom>
        {title}
      </Typography>
      <BucketBarChart
        buckets={chartBuckets}
        colorOf={(_, index) => colors[index]}
        selectedChooser={selectedChooser}
        showRatio={memberFiltered}
        height={Math.max(280, chartBuckets.length * 32 + 40)}
      />
      {!hideMutedCounts && muted.length > 0 && (
        <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
          {muted.map((bucket) => (
            <Typography key={bucket.label} variant="caption" color="text.secondary">
              {bucket.label}: {bucket.count}
            </Typography>
          ))}
        </Stack>
      )}
      {footer && <Box sx={{ mt: 2 }}>{footer}</Box>}
    </Paper>
  )
}
