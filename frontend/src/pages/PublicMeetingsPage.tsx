import { Box, Chip, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import type { MeetingEpisodePick, MeetingMoviePick, PublicMember, RatingScale } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { PublicMemberBadge } from '../components/PublicMemberBadge'
import { useAsync } from '../hooks/useAsync'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useYearTabs } from '../hooks/useYearTabs'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'
import { episodeCode } from '../utils/episode'
import { resolveTitle } from '../utils/title'

/** Read-only counterpart to `MeetingsPage` -- same year-tab grouping, but no per-member rating grid (the member
 * set a given pick shows can vary pick-to-pick here, since each is independently filtered by that member's own
 * `reviewsPublic` flag, unlike the authenticated table's fixed one-column-per-club-member layout), no drag-and-
 * drop, no editing. Deliberately a fresh, simpler component rather than a stripped-down `MeetingsPage` -- that
 * page's internals (optimistic rating saves, dnd-kit) have no public-view use and dragging them along would only
 * add risk to an unauthenticated surface. */
export function PublicMeetingsPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { data: bundle, loading, error, silentReload } = useAsync(() => publicApi.getMeetings(club.id), [club.id])
  useSmartPolling(silentReload, 5_000)
  const { dateStyle } = useDateDisplay()

  const meetings = bundle?.meetings ?? []
  const { years, effectiveYear, itemsForYear, setSelectedYear } = useYearTabs(meetings)
  const seasonNumbers = useSeasonNumbers(itemsForYear.flatMap((m) => m.episodes.map((pick) => pick.episode.seasonId)))
  const membersById = new Map((bundle?.members ?? []).map((m) => [m.id, m]))

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {years.length === 0 ? (
          <Typography color="text.secondary">Nothing public here yet.</Typography>
        ) : (
          <>
            <Tabs
              value={effectiveYear}
              onChange={(_, year) => setSelectedYear(year)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{ mb: 2 }}
            >
              {years.map((year) => (
                <Tab key={year} value={year} label={year} />
              ))}
            </Tabs>
            <Stack spacing={3}>
              {itemsForYear.map((meeting) => {
                if (meeting.movies.length === 0 && meeting.episodes.length === 0) return null
                return (
                  <Box key={meeting.id}>
                    <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                      {formatMeetingDate(meeting.date, dateStyle)}
                    </Typography>
                    <Stack spacing={1}>
                      {meeting.movies.map((pick) => (
                        <PublicMoviePickRow key={pick.movie.id} pick={pick} club={club} members={membersById} scales={club.ratingScales} />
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
                  </Box>
                )
              })}
            </Stack>
          </>
        )}
      </AsyncState>
    </Box>
  )
}

function ReviewChips({ reviews, members, scales }: { reviews: { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }[]; members: Map<string, PublicMember>; scales: RatingScale[] }) {
  const quality = scales.find((s) => s.type === 'QUALITY')
  const sentiment = scales.find((s) => s.type === 'SENTIMENT')

  return (
    <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      {reviews.map((review) => {
        const qualityLabel = quality?.options.find((o) => o.id === review.qualityOptionId)
        const sentimentLabel = sentiment?.options.find((o) => o.id === review.sentimentOptionId)
        const label = [qualityLabel?.label, sentimentLabel?.label].filter(Boolean).join(' / ')
        return (
          <Stack key={review.memberId} direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            <PublicMemberBadge member={members.get(review.memberId)} size={20} />
            {label && <Chip label={label} size="small" variant="outlined" />}
          </Stack>
        )
      })}
    </Stack>
  )
}

function PublicMoviePickRow({
  pick,
  club,
  members,
  scales,
}: {
  pick: MeetingMoviePick
  club: PublicClubOutletContext['club']
  members: Map<string, PublicMember>
  scales: RatingScale[]
}) {
  return (
    <Box sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <PublicMemberBadge member={members.get(pick.movie.chosenById)} />
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {resolveTitle(pick.movie, club)}
        </Typography>
        <ImdbLink imdbId={pick.movie.imdbId} />
      </Stack>
      {pick.reviews.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <ReviewChips reviews={pick.reviews} members={members} scales={scales} />
        </Box>
      )}
    </Box>
  )
}

function PublicEpisodePickRow({
  pick,
  club,
  members,
  scales,
  seasonInfo,
}: {
  pick: MeetingEpisodePick
  club: PublicClubOutletContext['club']
  members: Map<string, PublicMember>
  scales: RatingScale[]
  seasonInfo?: { number: number; seasonDigits: number; episodeDigits: number }
}) {
  const code = episodeCode(seasonInfo?.number, pick.episode.number, seasonInfo?.seasonDigits, seasonInfo?.episodeDigits)
  const seriesTitle = pick.series ? resolveTitle(pick.series, club) : null

  return (
    <Box sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        {pick.series && <PublicMemberBadge member={members.get(pick.series.chosenById)} />}
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {seriesTitle ? `${seriesTitle} ${code}` : code}
          {pick.episode.title ? ` - ${pick.episode.title}` : ''}
        </Typography>
        {pick.episode.imdbId && <ImdbLink imdbId={pick.episode.imdbId} />}
      </Stack>
      {pick.reviews.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <ReviewChips reviews={pick.reviews} members={members} scales={scales} />
        </Box>
      )}
    </Box>
  )
}
