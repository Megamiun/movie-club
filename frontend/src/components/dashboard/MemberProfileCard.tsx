import { Avatar, Chip, Paper, Stack, Typography } from '@mui/material'
import type { MemberProfile, MovieHighlight } from '../../api/types'
import { contrastTextColor } from '../../utils/color'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import type { LanguagePreferences } from '../../utils/title'

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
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

export function MemberProfileCard({ profile, club }: { profile: MemberProfile; club: LanguagePreferences }) {
  const color = profile.color ?? '#9e9e9e'

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
        <Avatar sx={{ bgcolor: color, color: contrastTextColor(color) }}>{initials(profile.displayName)}</Avatar>
        <Typography variant="h6">{profile.displayName}</Typography>
      </Stack>
      <Stack spacing={1}>
        <Typography variant="body2">
          <strong>Top rated:</strong> <TitleList movies={profile.topQualityMovies} club={club} />
        </Typography>
        <Typography variant="body2">
          <strong>Lowest rated:</strong> <TitleList movies={profile.bottomQualityMovies} club={club} />
        </Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2">
            <strong>Most picked genre:</strong>
          </Typography>
          {profile.mostPickedGenres.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              —
            </Typography>
          ) : (
            profile.mostPickedGenres.map((genre) => <Chip key={genre} label={genre} size="small" />)
          )}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2">
            <strong>Favorite genre:</strong>
          </Typography>
          {profile.bestLikedGenres.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              —
            </Typography>
          ) : (
            profile.bestLikedGenres.map((genre) => <Chip key={genre} label={genre} size="small" color="success" variant="outlined" />)
          )}
        </Stack>
      </Stack>
    </Paper>
  )
}
