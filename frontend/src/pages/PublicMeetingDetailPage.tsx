import { Box, Stack, Typography } from '@mui/material'
import { useOutletContext, useParams } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { PublicEpisodePickRow, PublicMoviePickRow } from '../components/PublicPickRows'
import { useAsync } from '../hooks/useAsync'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'

/** Read-only counterpart to `MeetingDetailPage` -- one meeting's picks, using the same rows as the public
 * Meetings tab. No swap/merge/postpone/delete controls. */
export function PublicMeetingDetailPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { meetingId } = useParams<{ meetingId: string }>()
  const { data: bundle, loading, error, silentReload } = useAsync(
    () => publicApi.getMeeting(club.id, meetingId!),
    [club.id, meetingId],
  )
  useSmartPolling(silentReload, 5_000)
  const { dateStyle } = useDateDisplay()

  const meeting = bundle?.meetings[0]
  const membersById = new Map((bundle?.members ?? []).map((m) => [m.id, m]))
  const seasonNumbers = useSeasonNumbers(meeting?.episodes.map((pick) => pick.episode.seasonId) ?? [])

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {meeting && (
          <>
            <Typography variant="h5" gutterBottom>
              {formatMeetingDate(meeting.date, dateStyle)}
            </Typography>
            <Stack spacing={1}>
              {meeting.movies.map((pick) => (
                <PublicMoviePickRow
                  key={pick.movie.id}
                  pick={pick}
                  club={club}
                  members={membersById}
                  scales={club.ratingScales}
                />
              ))}
              {meeting.episodes.map((pick) => (
                <PublicEpisodePickRow
                  key={pick.episode.id}
                  pick={pick}
                  club={club}
                  members={membersById}
                  scales={club.ratingScales}
                  seasonInfo={seasonNumbers?.get(pick.episode.seasonId)}
                />
              ))}
            </Stack>
            {meeting.movies.length === 0 && meeting.episodes.length === 0 && (
              <Typography color="text.secondary">Nothing picked yet.</Typography>
            )}
          </>
        )}
      </AsyncState>
    </Box>
  )
}
