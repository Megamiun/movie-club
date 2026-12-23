import { Box, Paper, Stack, Typography } from '@mui/material'
import type { MovieHighlight } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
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

function TimeStatRow({ minutes, chosenBy }: { minutes: number; chosenBy?: string }) {
  const hours = Math.floor(minutes / 60)
  const remainderMinutes = minutes % 60
  const days = minutes / 60 / 24
  const weeks = minutes / 60 / 24 / 7
  const label = (metric: string) => (chosenBy ? `${metric} chosen by ${chosenBy}` : metric)
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
      <StatCard label={label('Minutes')} value={minutes.toLocaleString()} />
      <StatCard label={label('Hours')} value={`${hours}h ${remainderMinutes}min`} />
      <StatCard label={label('Days')} value={days.toFixed(1)} subtitle={`${Math.floor(days)}d ${Math.round((days % 1) * 24)}h`} />
      <StatCard label={label('Weeks')} value={weeks.toFixed(2)} subtitle={weeksContext(weeks)} />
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
        <TimeStatRow minutes={totalRuntimeMinutes} />
        {chosenBy && chosenRuntimeMinutes != null && <TimeStatRow minutes={chosenRuntimeMinutes} chosenBy={chosenBy} />}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
          <StatCard label={chosenBy ? `Longest movie chosen by ${chosenBy}` : 'Longest movie'} value={<TitleList movies={longestMovies} club={club} />} subtitle={longestMovies[0]?.detail} />
          <StatCard label={chosenBy ? `Shortest movie chosen by ${chosenBy}` : 'Shortest movie'} value={<TitleList movies={shortestMovies} club={club} />} subtitle={shortestMovies[0]?.detail} />
          <StatCard label="Average" value={averageRuntimeMinutes != null ? `${Math.round(averageRuntimeMinutes)} min` : '—'} />
        </Box>
      </Stack>
    </Paper>
  )
}
