import { Paper, Stack, Typography } from '@mui/material'
import type { MovieHighlight } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import type { LanguagePreferences } from '../../utils/title'
import { EmptyState } from './EmptyState'
import { StatCard } from './StatCard'

interface Props {
  movieCount: number
  totalRuntimeMinutes: number
  averageRuntimeMinutes: number | null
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

function weeksContext(weeks: number): string {
  if (weeks >= 1) {
    const wholeWeeks = Math.floor(weeks)
    return `That's over ${wholeWeeks} full week${wholeWeeks > 1 ? 's' : ''} of nonstop watching, 24h a day!`
  }
  return `That's ${Math.round(weeks * 100)}% of a full week, watching movies 24h a day!`
}

export function DurationStatsCard({ movieCount, totalRuntimeMinutes, averageRuntimeMinutes, longestMovies, shortestMovies, club }: Props) {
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

  const hours = Math.floor(totalRuntimeMinutes / 60)
  const remainderMinutes = totalRuntimeMinutes % 60
  const days = totalRuntimeMinutes / 60 / 24
  const weeks = totalRuntimeMinutes / 60 / 24 / 7

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" gutterBottom>
        How much time have we spent watching?
      </Typography>
      <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', mb: 2 }}>
        <StatCard label="Minutes" value={totalRuntimeMinutes.toLocaleString()} />
        <StatCard label="Hours" value={`${hours}h ${remainderMinutes}min`} />
        <StatCard label="Days" value={days.toFixed(1)} subtitle={`${Math.floor(days)}d ${Math.round((days % 1) * 24)}h`} />
        <StatCard label="Weeks" value={weeks.toFixed(2)} subtitle={weeksContext(weeks)} />
      </Stack>
      <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }}>
        <StatCard label="Longest movie" value={<TitleList movies={longestMovies} club={club} />} subtitle={longestMovies[0]?.detail} />
        <StatCard label="Shortest movie" value={<TitleList movies={shortestMovies} club={club} />} subtitle={shortestMovies[0]?.detail} />
        <StatCard label="Average" value={averageRuntimeMinutes != null ? `${Math.round(averageRuntimeMinutes)} min` : '—'} />
      </Stack>
    </Paper>
  )
}
