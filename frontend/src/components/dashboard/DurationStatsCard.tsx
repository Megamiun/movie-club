import { Box, Paper, Stack, Typography } from '@mui/material'
import type { MovieHighlight } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import { formatDuration } from '../../utils/duration'
import type { LanguagePreferences } from '../../utils/title'
import { EmptyState } from './EmptyState'
import { StatCard } from './StatCard'

interface Props {
  /** When set, the longest/shortest cards name this member as the one who chose those movies. */
  chosenBy?: string
  movieCount: number
  totalRuntimeMinutes: number
  averageRuntimeMinutes: number | null
  chosenRuntimeMinutes: number | null
  longestMovies: MovieHighlight[]
  shortestMovies: MovieHighlight[]
  club: LanguagePreferences
}

function TitleList({ movies, club }: { movies: MovieHighlight[]; club: LanguagePreferences }) {
  const title = useMovieHighlightTitle(movies[0], club)
  if (movies.length === 0) return <>—</>
  if (movies.length === 1) return <>{title}</>
  return (
    <>
      {title} (+{movies.length - 1} more)
    </>
  )
}

function TimeStatRow({
  minutes,
  totalMinutes,
  chosenBy,
}: {
  minutes: number
  totalMinutes?: number
  chosenBy?: string
}) {
  const days = minutes / 60 / 24
  const weeks = minutes / 60 / 24 / 7
  const withTotal = (personal: string, total: string | null) =>
    total == null ? (
      personal
    ) : (
      <>
        {personal}
        <Box component="span" sx={{ color: 'text.disabled' }}>
          /{total}
        </Box>
      </>
    )
  const label = (metric: string) => (chosenBy ? `${metric} chosen by ${chosenBy}` : metric)
  const totalDays = totalMinutes != null ? totalMinutes / 60 / 24 : null
  const totalWeeks = totalMinutes != null ? totalMinutes / 60 / 24 / 7 : null
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
        gap: 2,
      }}
    >
      <StatCard
        label={label('Minutes')}
        value={withTotal(minutes.toLocaleString(), totalMinutes != null ? totalMinutes.toLocaleString() : null)}
      />
      <StatCard
        label={label('Hours')}
        value={withTotal((minutes / 60).toFixed(1), totalMinutes != null ? (totalMinutes / 60).toFixed(1) : null)}
        subtitle={`${Math.floor(minutes / 60)}h ${minutes % 60}m`}
      />
      <StatCard
        label={label('Days')}
        value={withTotal(days.toFixed(1), totalDays != null ? totalDays.toFixed(1) : null)}
        subtitle={`${Math.floor(days)}d ${Math.round((days % 1) * 24)}h`}
      />
      <StatCard
        label={label('Weeks')}
        value={withTotal(weeks.toFixed(2), totalWeeks != null ? totalWeeks.toFixed(2) : null)}
        subtitle={weeksContext(weeks)}
      />
    </Box>
  )
}

function weeksContext(weeks: number): string {
  if (weeks >= 1) {
    const wholeWeeks = Math.floor(weeks)
    return `That's over ${wholeWeeks} full week${wholeWeeks > 1 ? 's' : ''} of nonstop watching, 24h a day!`
  }
  return `That's ${Math.round(weeks * 100)}% of a full week, watching movies 24h a day!`
}

export function DurationStatsCard({
  movieCount,
  totalRuntimeMinutes,
  averageRuntimeMinutes,
  longestMovies,
  shortestMovies,
  chosenRuntimeMinutes,
  club,
  chosenBy,
}: Props) {
  if (movieCount === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          Time watched
        </Typography>
        <EmptyState message="No movies watched in this period yet." />
      </Paper>
    )
  }

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" gutterBottom>
        How much time have we spent watching?
      </Typography>
      <Stack spacing={2}>
        <TimeStatRow
          minutes={chosenBy && chosenRuntimeMinutes != null ? chosenRuntimeMinutes : totalRuntimeMinutes}
          totalMinutes={chosenBy && chosenRuntimeMinutes != null ? totalRuntimeMinutes : undefined}
          chosenBy={chosenBy && chosenRuntimeMinutes != null ? chosenBy : undefined}
        />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
          <StatCard
            label={chosenBy ? `Longest movie chosen by ${chosenBy}` : 'Longest movie'}
            value={<TitleList movies={longestMovies} club={club} />}
            subtitle={longestMovies[0]?.detail}
          />
          <StatCard
            label={chosenBy ? `Shortest movie chosen by ${chosenBy}` : 'Shortest movie'}
            value={<TitleList movies={shortestMovies} club={club} />}
            subtitle={shortestMovies[0]?.detail}
          />
          <StatCard
            label="Average"
            value={averageRuntimeMinutes != null ? formatDuration(Math.round(averageRuntimeMinutes)) : '—'}
          />
        </Box>
      </Stack>
    </Paper>
  )
}
