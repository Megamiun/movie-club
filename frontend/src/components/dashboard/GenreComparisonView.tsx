import { useState } from 'react'
import { Box, Button, MenuItem, Paper, Select, Stack, Typography } from '@mui/material'
import { dashboardApi } from '../../api/dashboard'
import type { Bucket } from '../../api/types'
import { useAsync } from '../../hooks/useAsync'
import { CategoryDistributionCard } from './CategoryDistributionCard'

interface Props {
  clubId: string
  currentLabel: string
  currentBuckets: Bucket[]
  availableYears: number[]
}

/** #4's "compare two periods" AC, built on top of the one dashboard endpoint instead of a bespoke comparison
 * route -- fetches a second whole year's stats and renders its genre breakdown beside the current period's own,
 * reusing `CategoryDistributionCard` for both sides rather than a dedicated comparison chart. */
export function GenreComparisonView({ clubId, currentLabel, currentBuckets, availableYears }: Props) {
  const [enabled, setEnabled] = useState(false)
  const [compareYear, setCompareYear] = useState(availableYears[0] ?? new Date().getFullYear())

  const { data: compareStats, loading: compareLoading } = useAsync(
    () => (enabled ? dashboardApi.get(clubId, `${compareYear}-01-01`, `${compareYear}-12-31`) : Promise.resolve(null)),
    [clubId, compareYear, enabled],
  )

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
        <Typography variant="h6">Genres</Typography>
        <Button size="small" variant={enabled ? 'contained' : 'outlined'} onClick={() => setEnabled((value) => !value)}>
          {enabled ? 'Hide comparison' : 'Compare periods'}
        </Button>
        {enabled && (
          <Select size="small" value={compareYear} onChange={(e) => setCompareYear(Number(e.target.value))}>
            {(availableYears.length > 0 ? availableYears : [compareYear]).map((year) => (
              <MenuItem key={year} value={year}>
                {year}
              </MenuItem>
            ))}
          </Select>
        )}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: enabled ? { xs: '1fr', md: 'repeat(2, 1fr)' } : '1fr', gap: 2 }}>
        <CategoryDistributionCard title={currentLabel} buckets={currentBuckets} emptyMessage="No genres to show for this period." />
        {enabled && !compareLoading && compareStats && (
          <CategoryDistributionCard title={String(compareYear)} buckets={compareStats.genreCounts} emptyMessage="No genres for this period." />
        )}
      </Box>
    </Paper>
  )
}
