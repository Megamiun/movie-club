import { useMemo, useState } from 'react'
import { Box, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { useResolvedColorMode } from '../../hooks/useResolvedColorMode'
import type { Bucket } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import { countFor, mergeChooserCounts, rankBuckets } from '../../utils/chooserCounts'
import type { LanguagePreferences } from '../../utils/title'
import { sequentialColor } from '../../utils/vibrantPalette'
import { BucketBarChart, type ChooserSeries } from './BucketBarChart'
import { EmptyState } from './EmptyState'

interface Props {
  /** One bucket per release year, sorted ascending -- decade grouping happens here, not on the backend, since
   * this is the only consumer that needs it. */
  buckets: Bucket[]
  emptyMessage: string
  club: LanguagePreferences
  selectedChooser?: ChooserSeries
}

/** Tall enough for every row to keep its label. */
const ROW_HEIGHT = 20

function groupByDecade(buckets: Bucket[]): Bucket[] {
  const byDecade = new Map<string, Bucket>()
  for (const bucket of buckets) {
    const year = Number(bucket.label)
    const decade = `${Math.floor(year / 10) * 10}s`
    const existing = byDecade.get(decade)
    if (existing) {
      existing.count += bucket.count
      existing.movies.push(...bucket.movies)
      existing.chooserCounts = mergeChooserCounts([existing.chooserCounts, bucket.chooserCounts])
    } else {
      byDecade.set(decade, {
        label: decade,
        count: bucket.count,
        movies: [...bucket.movies],
        chooserCounts: bucket.chooserCounts,
      })
    }
  }
  return [...byDecade.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function TimelineCard({ buckets, emptyMessage, club, selectedChooser }: Props) {
  const resolvedMode = useResolvedColorMode()
  const [grouping, setGrouping] = useState<'year' | 'decade'>('decade')

  const grouped = useMemo(() => (grouping === 'decade' ? groupByDecade(buckets) : buckets), [buckets, grouping])
  const chooserId = selectedChooser?.memberId
  const maxCount = Math.max(1, ...grouped.map((bucket) => countFor(bucket, chooserId)))

  const counted = buckets.filter((bucket) => countFor(bucket, chooserId) > 0)
  const oldest = counted.at(0)
  const newest = counted.at(-1)
  const favoriteDecade = rankBuckets(groupByDecade(counted), chooserId).at(0)
  const movieOf = (bucket: Bucket | undefined) =>
    bucket?.movies.find((movie) => chooserId === undefined || movie.chosenById === chooserId)
  const oldestTitle = useMovieHighlightTitle(movieOf(oldest), club)
  const newestTitle = useMovieHighlightTitle(movieOf(newest), club)

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack
        direction="row"
        sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}
      >
        <Typography variant="h6">Release years</Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={grouping}
          onChange={(_, value: 'year' | 'decade' | null) => value && setGrouping(value)}
        >
          <ToggleButton value="year">By year</ToggleButton>
          <ToggleButton value="decade">By decade</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {buckets.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <>
          <BucketBarChart
            buckets={grouped}
            colorOf={(bucket) => sequentialColor(bucket.count / maxCount, resolvedMode)}
            selectedChooser={selectedChooser}
            height={Math.max(280, grouped.length * ROW_HEIGHT + 40)}
          />
          <Box sx={{ mt: 2 }}>
            {oldest && (
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 600 }}>
                  Oldest:
                </Box>{' '}
                {oldestTitle} ({oldest.label})
              </Typography>
            )}
            {newest && (
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 600 }}>
                  Newest:
                </Box>{' '}
                {newestTitle} ({newest.label})
              </Typography>
            )}
            {favoriteDecade && (
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 600 }}>
                  Favorite decade:
                </Box>{' '}
                {favoriteDecade.label}
              </Typography>
            )}
          </Box>
        </>
      )}
    </Paper>
  )
}
