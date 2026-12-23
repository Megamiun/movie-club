import { Avatar, Box, Chip, Paper, Stack, Typography } from '@mui/material'
import { rankingApi } from '../../api/ranking'
import type { MemberProfile, RankedMovie } from '../../api/types'
import { contrastTextColor } from '../../utils/color'
import { resolveTitle, type LanguagePreferences } from '../../utils/title'
import { useAsync } from '../../hooks/useAsync'
import { useMemberPhotos } from '../../settings/MemberPhotoContext'

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

const TOP_PICKS_COUNT = 4

function rankedTitle(movie: RankedMovie, club: LanguagePreferences) {
  return resolveTitle(
    {
      originalTitle: movie.originalTitle,
      originalLanguage: movie.originalLanguage,
      translations: movie.translations,
      customTitle: null,
      displayTitlePreference: 'ORIGINAL',
      displayLanguageCode: null,
    },
    club,
  )
}

function RankedPosters({
  movies,
  width,
  club,
}: {
  movies: RankedMovie[]
  width: number | string
  club: LanguagePreferences
}) {
  return (
    <Stack direction="row" spacing={1}>
      {movies.map((movie, index) => (
        <Box
          key={movie.movieId}
          component="img"
          src={movie.posterUrl ?? undefined}
          alt={rankedTitle(movie, club)}
          title={`${index + 1}. ${rankedTitle(movie, club)}`}
          sx={{
            width,
            maxWidth: 80,
            aspectRatio: '2 / 3',
            objectFit: 'cover',
            borderRadius: 1,
            bgcolor: 'action.hover',
          }}
        />
      ))}
    </Stack>
  )
}

export function MemberProfileCard({
  profile,
  club,
  clubId,
}: {
  profile: MemberProfile
  club: LanguagePreferences
  clubId: string
}) {
  const color = profile.color ?? '#9e9e9e'
  const { showPhotos } = useMemberPhotos()
  const { data: ranked, error: rankedError } = useAsync(
    () => rankingApi.listMovies(clubId, profile.memberId),
    [clubId, profile.memberId],
  )
  const placed = (ranked ?? []).filter((item) => item.position !== null)
  const topPicks = placed.slice(0, TOP_PICKS_COUNT)
  const lowestPick = placed.length > 1 ? placed.at(-1) : undefined

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
        <Avatar
          src={showPhotos ? (profile.photoUrl ?? undefined) : undefined}
          sx={{ bgcolor: color, color: contrastTextColor(color) }}
        >
          {initials(profile.displayName)}
        </Avatar>
        <Typography variant="h6">{profile.displayName}</Typography>
      </Stack>
      <Stack spacing={1}>
        <Box>
          <Typography variant="body2" sx={{ mb: 0.5 }}>
            <strong>Top picks:</strong>
          </Typography>
          {rankedError ? (
            <Typography variant="body2" color="text.secondary">
              Ranking unavailable
            </Typography>
          ) : topPicks.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No ranked movies yet
            </Typography>
          ) : (
            <RankedPosters movies={topPicks} width="24%" club={club} />
          )}
        </Box>
        {lowestPick && (
          <Typography variant="body2">
            <strong>Lowest pick:</strong> {rankedTitle(lowestPick, club)}
          </Typography>
        )}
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
            profile.bestLikedGenres.map((genre) => (
              <Chip key={genre} label={genre} size="small" color="success" variant="outlined" />
            ))
          )}
        </Stack>
      </Stack>
    </Paper>
  )
}
