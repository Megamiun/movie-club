import { useState } from 'react'
import { Box, Button, MenuItem, Paper, Select, Stack, Typography } from '@mui/material'
import { dashboardApi } from '../../api/dashboard'
import type { Bucket } from '../../api/types'
import { useAsync } from '../../hooks/useAsync'
import { assignColorIndexes, foldToOther, OTHER_LABEL } from '../../utils/bucketColors'
import { rankBuckets } from '../../utils/chooserCounts'
import type { ChooserSeries } from './BucketBarChart'
import { CategoryDistributionCard } from './CategoryDistributionCard'
import { useToday } from '../../hooks/useToday'

interface Props {
  clubId: string
  currentLabel: string
  /** Set when the dashboard shows a single year. */
  currentYear?: number
  currentBuckets: Bucket[]
  availableYears: number[]
  memberId: string | null
  includeUnrated: boolean
  selectedChooser?: ChooserSeries
}

/** Compares two periods' genre breakdowns by fetching a second whole year through the same dashboard endpoint,
 * rather than a bespoke comparison route, and rendering both sides with `CategoryDistributionCard`. */
export function GenreComparisonView({
  clubId,
  currentLabel,
  currentYear,
  currentBuckets,
  availableYears,
  memberId,
  includeUnrated,
  selectedChooser,
}: Props) {
  const [enabled, setEnabled] = useState(false)
  const today = useToday()
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  const referenceYear = currentYear ?? today.getFullYear()
  const earlierYears = availableYears.filter((year) => year < referenceYear)
  const compareYear = chosenYear ?? (earlierYears.length > 0 ? Math.max(...earlierYears) : referenceYear)
  const currentColorIndexes = assignColorIndexes(
    foldToOther(rankBuckets(currentBuckets, selectedChooser?.memberId))
      .map((bucket) => bucket.label)
      .filter((label) => label !== OTHER_LABEL),
  )

  const { data: compareStats, loading: compareLoading } = useAsync(
    () =>
      enabled
        ? dashboardApi.get(clubId, `${compareYear}-01-01`, `${compareYear}-12-31`, includeUnrated, memberId)
        : Promise.resolve(null),
    [clubId, compareYear, enabled, includeUnrated, memberId],
  )

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        <Typography variant="h6">Genres</Typography>
        <Button size="small" variant={enabled ? 'contained' : 'outlined'} onClick={() => setEnabled((value) => !value)}>
          {enabled ? 'Hide comparison' : 'Compare periods'}
        </Button>
        {enabled && (
          <Select size="small" value={compareYear} onChange={(e) => setChosenYear(Number(e.target.value))}>
            {(availableYears.length > 0 ? availableYears : [compareYear]).map((year) => (
              <MenuItem key={year} value={year}>
                {year}
              </MenuItem>
            ))}
          </Select>
        )}
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: enabled ? { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' } : 'minmax(0, 1fr)',
          gap: 2,
        }}
      >
        <CategoryDistributionCard
          title={currentLabel}
          buckets={currentBuckets}
          emptyMessage="No genres to show for this period."
          selectedChooser={selectedChooser}
          orderByChooser
        />
        {enabled && !compareLoading && compareStats && (
          <CategoryDistributionCard
            title={String(compareYear)}
            buckets={compareStats.genreCounts}
            emptyMessage="No genres for this period."
            selectedChooser={selectedChooser}
            orderByChooser
            colorIndexByLabel={currentColorIndexes}
          />
        )}
      </Box>
    </Paper>
  )
}
