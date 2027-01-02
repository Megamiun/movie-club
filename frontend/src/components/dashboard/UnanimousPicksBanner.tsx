import { Alert, Chip, Stack, Typography } from '@mui/material'
import type { UnanimousPick } from '../../api/types'
import { useMovieHighlightTitle } from '../../hooks/useMovieHighlightTitle'
import type { LanguagePreferences } from '../../utils/title'

function PickChip({ pick, club }: { pick: UnanimousPick; club: LanguagePreferences }) {
  const title = useMovieHighlightTitle(pick.movie, club)
  return <Chip label={`${title} (${pick.raterCount})`} />
}

export function UnanimousPicksBanner({ picks, club }: { picks: UnanimousPick[]; club: LanguagePreferences }) {
  if (picks.length === 0) {
    return <Alert severity="info">We haven't reached a perfect consensus in this period yet!</Alert>
  }

  return (
    <Alert severity="success">
      <Typography variant="subtitle1" sx={{ mb: 1 }}>
        Perfect match! Movies everyone rated at the top
      </Typography>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        {picks.map((pick) => (
          <PickChip key={pick.movie.movieId} pick={pick} club={club} />
        ))}
      </Stack>
    </Alert>
  )
}
