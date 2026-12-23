import { useMemo, useState } from 'react'
import { Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import type { Bucket } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import type { LanguagePreferences } from '../../utils/title'
import { sequentialColor } from '../../utils/vibrantPalette'
import { BucketBarChart } from './BucketBarChart'
import { EmptyState } from './EmptyState'

interface Props {
  /** One bucket per release year, sorted ascending -- decade grouping happens here, not on the backend, since
   * this is the only consumer that needs it. */
  buckets: Bucket[]
  emptyMessage: string
  club: LanguagePreferences
}

function groupByDecade(buckets: Bucket[]): Bucket[] {
  const byDecade = new Map<string, Bucket>()
  for (const bucket of buckets) {
    const year = Number(bucket.label)
    const decade = `${Math.floor(year / 10) * 10}s`
    const existing = byDecade.get(decade)
    if (existing) {
      existing.count += bucket.count
      existing.movies.push(...bucket.movies)
    } else {
      byDecade.set(decade, { label: decade, count: bucket.count, movies: [...bucket.movies] })
    }
  }
  return [...byDecade.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function TimelineCard({ buckets, emptyMessage, club }: Props) {
  const { mode } = useColorScheme()
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'
  const [grouping, setGrouping] = useState<'year' | 'decade'>('decade')

  const grouped = useMemo(() => (grouping === 'decade' ? groupByDecade(buckets) : buckets), [buckets, grouping])
  const maxCount = Math.max(1, ...grouped.map((bucket) => bucket.count))
  const total = grouped.reduce((sum, bucket) => sum + bucket.count, 0)

  const oldest = buckets.at(0)
  const newest = buckets.at(-1)
  const favoriteDecade = useMemo(() => [...groupByDecade(buckets)].sort((a, b) => b.count - a.count).at(0), [buckets])
  const oldestTitle = useMovieHighlightTitle(oldest?.movies[0], club)
  const newestTitle = useMovieHighlightTitle(newest?.movies[0], club)

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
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
          <BucketBarChart buckets={grouped} colorOf={(bucket) => sequentialColor(bucket.count / maxCount, resolvedMode)} totalForPercent={total} />
          <Stack direction="row" spacing={3} sx={{ mt: 1, flexWrap: 'wrap' }}>
            {oldest && (
              <Typography variant="body2">
                Oldest: {oldestTitle} ({oldest.label})
              </Typography>
            )}
            {newest && (
              <Typography variant="body2">
                Newest: {newestTitle} ({newest.label})
              </Typography>
            )}
            {favoriteDecade && <Typography variant="body2">Favorite decade: {favoriteDecade.label}</Typography>}
          </Stack>
        </>
      )}
    </Paper>
  )
}
