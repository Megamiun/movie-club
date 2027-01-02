import { Box, Paper, Stack, Typography } from '@mui/material'
import type { MovieHighlight } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import { formatDuration } from '../../utils/duration'
import type { LanguagePreferences } from '../../utils/title'
import { EmptyState } from './EmptyState'
import { StatCard } from './StatCard'

interface Props {
  /** When set, every figure is about the movies this member chose. */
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

function TimeStatRow({ minutes, totalMinutes }: { minutes: number; totalMinutes?: number }) {
  const hours = minutes / 60
  const days = hours / 24
  const weeks = days / 7
  const outOf = (format: (total: number) => string) =>
    totalMinutes === undefined ? undefined : `of ${format(totalMinutes)}`
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
        gap: 2,
      }}
    >
      <StatCard label="Minutes" value={minutes.toLocaleString()} outOf={outOf((total) => total.toLocaleString())} />
      <StatCard
        label="Hours"
        value={hours.toFixed(1)}
        outOf={outOf((total) => (total / 60).toFixed(1))}
        subtitle={`${Math.floor(hours)}h ${minutes % 60}m`}
      />
      <StatCard
        label="Days"
        value={days.toFixed(1)}
        outOf={outOf((total) => (total / 60 / 24).toFixed(1))}
        subtitle={`${Math.floor(days)}d ${Math.floor(hours % 24)}h`}
      />
      <StatCard
        label="Weeks"
        value={weeks.toFixed(2)}
        outOf={outOf((total) => (total / 60 / 24 / 7).toFixed(2))}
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

  const hasChooser = chosenBy !== undefined && chosenRuntimeMinutes != null

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" gutterBottom>
        {hasChooser ? `How much time went to ${chosenBy}'s picks?` : 'How much time have we spent watching?'}
      </Typography>
      <Stack spacing={2}>
        <TimeStatRow
          minutes={hasChooser ? chosenRuntimeMinutes : totalRuntimeMinutes}
          totalMinutes={hasChooser ? totalRuntimeMinutes : undefined}
        />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
          <StatCard
            label={hasChooser ? 'Longest pick' : 'Longest movie'}
            value={<TitleList movies={longestMovies} club={club} />}
            subtitle={longestMovies[0]?.detail}
          />
          <StatCard
            label={hasChooser ? 'Shortest pick' : 'Shortest movie'}
            value={<TitleList movies={shortestMovies} club={club} />}
            subtitle={shortestMovies[0]?.detail}
          />
          <StatCard
            label={hasChooser ? 'Average pick' : 'Average'}
            value={averageRuntimeMinutes != null ? formatDuration(Math.round(averageRuntimeMinutes)) : '—'}
          />
        </Box>
      </Stack>
    </Paper>
  )
}
