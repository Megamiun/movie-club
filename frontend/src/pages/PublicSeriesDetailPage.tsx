import { Box, Chip, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material'
import { Link as RouterLink, useOutletContext, useParams } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { PublicMemberBadge } from '../components/PublicMemberBadge'
import { ReviewChips } from '../components/PublicPickRows'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { ratingLabel } from '../utils/rating'
import { resolveTitle } from '../utils/title'

/** Read-only counterpart to `SeriesDetailPage` -- title, reviews, and the season list. No custom-title, refresh,
 * rating, or season-add controls. */
export function PublicSeriesDetailPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { seriesId } = useParams<{ seriesId: string }>()
  const { data: detail, loading, error, silentReload } = useAsync(
    () => publicApi.getSeriesDetail(club.id, seriesId!),
    [club.id, seriesId],
  )
  useSmartPolling(silentReload, 7500)

  const membersById = new Map((detail?.members ?? []).map((m) => [m.id, m]))

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {detail && (
          <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
              <Typography variant="h5" sx={{ mb: 0 }}>
                {resolveTitle(detail.series, club)}
              </Typography>
              <ImdbLink imdbId={detail.series.imdbId} />
            </Stack>

            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 3 }}>
              {detail.series.year && <Chip size="small" label={detail.series.year} />}
              {detail.series.creator && <Chip size="small" label={`Created by ${detail.series.creator}`} />}
              {ratingLabel(detail.series) && <Chip size="small" label={ratingLabel(detail.series)} />}
              <PublicMemberBadge member={membersById.get(detail.series.chosenById)} size={24} />
            </Stack>

            <Typography variant="subtitle1" gutterBottom>
              Reviews
            </Typography>
            {detail.reviews.length === 0 ? (
              <Typography color="text.secondary" sx={{ mb: 3 }}>
                No public reviews yet.
              </Typography>
            ) : (
              <Box sx={{ mb: 3 }}>
                <ReviewChips reviews={detail.reviews} members={membersById} scales={club.ratingScales} />
              </Box>
            )}

            <Typography variant="h6" gutterBottom>
              Seasons
            </Typography>
            <List>
              {detail.seasons.length === 0 && <Typography color="text.secondary">No seasons yet.</Typography>}
              {[...detail.seasons]
                .sort((a, b) => a.number - b.number)
                .map((season) => (
                  <ListItemButton
                    key={season.id}
                    component={RouterLink}
                    to={`/public/${club.id}/series/${detail.series.id}/seasons/${season.id}`}
                    divider
                  >
                    <ListItemText primary={`Season ${season.number}${season.title ? ` — ${season.title}` : ''}`} />
                  </ListItemButton>
                ))}
            </List>
          </>
        )}
      </AsyncState>
    </Box>
  )
}
