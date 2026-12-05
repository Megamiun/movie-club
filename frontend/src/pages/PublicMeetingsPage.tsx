import { Box, Chip, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import type { MeetingEpisodePick, MeetingMoviePick, PublicMember, RatingScale } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { CountryFlags } from '../components/CountryFlags'
import { ImdbLink } from '../components/ImdbLink'
import { MediaTypeFilterButtons } from '../components/MediaTypeFilterButtons'
import { PublicMemberBadge } from '../components/PublicMemberBadge'
import { TruncatedList } from '../components/TruncatedList'
import { useAsync } from '../hooks/useAsync'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useYearTabs } from '../hooks/useYearTabs'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'
import { formatDuration } from '../utils/duration'
import { episodeCode } from '../utils/episode'
import { ratingLabel } from '../utils/rating'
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
  // Plain component state, not localStorage-persisted like the authenticated pages' equivalent toggle -- this is
  // an anonymous, possibly-shared browser, so there's no single viewer's preference to remember across visits.
  const [typeFilters, setTypeFilters] = useState({ showMovies: true, showEpisodes: false })

  const meetings = bundle?.meetings ?? []
  const { years, effectiveYear, itemsForYear, setSelectedYear } = useYearTabs(meetings)
  const seasonNumbers = useSeasonNumbers(itemsForYear.flatMap((m) => m.episodes.map((pick) => pick.episode.seasonId)))
  const membersById = new Map((bundle?.members ?? []).map((m) => [m.id, m]))

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="h5" sx={{ mb: 0 }}>
          Meetings
        </Typography>
        <MediaTypeFilterButtons filters={typeFilters} onChange={setTypeFilters} />
      </Stack>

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
                const visibleMovies = typeFilters.showMovies ? meeting.movies : []
                const visibleEpisodes = typeFilters.showEpisodes ? meeting.episodes : []
                if (visibleMovies.length === 0 && visibleEpisodes.length === 0) return null
                return (
                  <Box key={meeting.id}>
                    <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                      {formatMeetingDate(meeting.date, dateStyle)}
                    </Typography>
                    <Stack spacing={1}>
                      {visibleMovies.map((pick) => (
                        <PublicMoviePickRow key={pick.movie.id} pick={pick} club={club} members={membersById} scales={club.ratingScales} />
                      ))}
                      {visibleEpisodes.map((pick) => (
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

/** Year/director/runtime/genre/country/rating line shared by [PublicMoviePickRow]/[PublicEpisodePickRow] -- same
 * fields as the private Meetings table's own columns, built from the exact same shared utilities/components
 * (`formatDuration`, `CountryFlags`, `TruncatedList`, `ratingLabel`) so formatting can never drift between the
 * two surfaces, just arranged as one flowing line instead of fixed table columns. A field is omitted entirely
 * (not shown as "—") when absent -- unlike the table, this isn't a fixed grid where every cell needs *something*
 * to keep columns aligned. */
function PickMetaLine({
  year,
  director,
  directorImdbId,
  runtimeMinutes,
  genre,
  originCountry,
  rating,
}: {
  year: number | null
  director: string | null
  directorImdbId: string | null
  runtimeMinutes: number | null
  genre: string[] | null
  originCountry: string[] | null
  rating: string | null
}) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
      {year && (
        <Typography variant="body2" color="text.secondary">
          {year}
        </Typography>
      )}
      {director && (
        <Typography variant="body2" color="text.secondary">
          {directorImdbId ? (
            <ImdbLink imdbId={directorImdbId} kind="name" variant="text">
              {director}
            </ImdbLink>
          ) : (
            director
          )}
        </Typography>
      )}
      {runtimeMinutes && (
        <Typography variant="body2" color="text.secondary">
          {formatDuration(runtimeMinutes)}
        </Typography>
      )}
      {genre && genre.length > 0 && <TruncatedList items={genre} maxChars={20} />}
      {originCountry && originCountry.length > 0 && <CountryFlags codes={originCountry} />}
      {rating && (
        <Typography variant="body2" color="text.secondary">
          {rating}
        </Typography>
      )}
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
      <PickMetaLine
        year={pick.movie.year}
        director={pick.movie.director}
        directorImdbId={pick.movie.directorImdbId}
        runtimeMinutes={pick.movie.runtimeMinutes}
        genre={pick.movie.genre}
        originCountry={pick.movie.originCountry}
        rating={ratingLabel(pick.movie)}
      />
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
  // Same preference order as the private table's own `displayYear` -- the episode's own air year first (more
  // precise than the series' year), falling back to the series' year when it hasn't aired/been refreshed yet.
  const year = pick.episode.airDate ? Number(pick.episode.airDate.slice(0, 4)) : (pick.series?.year ?? null)
  // Same series-creator fallback as the private table -- directorImdbId only applies when director actually
  // came from the episode's own field, not the series-level fallback.
  const director = pick.episode.director ?? pick.series?.creator ?? null
  const directorImdbId = pick.episode.director ? pick.episode.directorImdbId : null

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
      <PickMetaLine
        year={year}
        director={director}
        directorImdbId={directorImdbId}
        runtimeMinutes={pick.episode.runtimeMinutes}
        genre={pick.series?.genre ?? null}
        originCountry={pick.series?.originCountry ?? null}
        rating={ratingLabel(pick.episode)}
      />
      {pick.reviews.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <ReviewChips reviews={pick.reviews} members={members} scales={scales} />
        </Box>
      )}
    </Box>
  )
}
