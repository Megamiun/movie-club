import { Box, Stack, Typography } from '@mui/material'
import { useOutletContext, useParams } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { PublicEpisodePickRow, ReviewChips } from '../components/PublicPickRows'
import { digitsOf } from '../hooks/useSeasonNumbers'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'

/** Read-only counterpart to `SeasonDetailPage` -- the season's episodes with every public reviewer's ratings, and
 * the season's own reviews. No assign-to-meeting, rating, or refresh controls. */
export function PublicSeasonDetailPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { seriesId, seasonId } = useParams<{ seriesId: string; seasonId: string }>()
  const { data: detail, loading, error, silentReload } = useAsync(
    () => publicApi.getSeason(club.id, seriesId!, seasonId!),
    [club.id, seriesId, seasonId],
  )
  useSmartPolling(silentReload, 7500)

  const membersById = new Map((detail?.members ?? []).map((m) => [m.id, m]))
  const seasonDigits = digitsOf(Math.max(0, ...(detail?.siblings.map((s) => s.number) ?? [])))
  const episodeDigits = digitsOf(Math.max(0, ...(detail?.episodes.map((p) => p.episode.number) ?? [])))

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {detail && (
          <>
            <Typography variant="h5" gutterBottom>
              {`Season ${detail.season.number}${detail.season.title ? ` — ${detail.season.title}` : ''}`}
            </Typography>

            {detail.reviews.length > 0 && (
              <Stack spacing={1} sx={{ mb: 3 }}>
                <Typography variant="subtitle1">Season reviews</Typography>
                <ReviewChips reviews={detail.reviews} members={membersById} scales={club.ratingScales} />
              </Stack>
            )}

            {detail.episodes.length === 0 ? (
              <Typography color="text.secondary">No episodes yet.</Typography>
            ) : (
              <Stack spacing={1}>
                {[...detail.episodes]
                  .sort((a, b) => a.episode.number - b.episode.number)
                  .map((pick) => (
                    <PublicEpisodePickRow
                      key={pick.episode.id}
                      pick={pick}
                      club={club}
                      members={membersById}
                      scales={club.ratingScales}
                      seasonInfo={{ number: detail.season.number, seasonDigits, episodeDigits }}
                    />
                  ))}
              </Stack>
            )}
          </>
        )}
      </AsyncState>
    </Box>
  )
}
