import { Box, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useState } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { MediaTypeFilterButtons } from '../components/MediaTypeFilterButtons'
import { PublicEpisodePickRow, PublicMoviePickRow } from '../components/PublicPickRows'
import { useAsync } from '../hooks/useAsync'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useYearTabs } from '../hooks/useYearTabs'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'

/** Read-only counterpart to `MeetingsPage` -- same year-tab grouping, but no per-member rating grid (each pick's
 * visible members varies by their own `reviewsPublic` flag, unlike the authenticated table's fixed columns), no
 * drag-and-drop, no editing. A fresh component rather than a stripped-down `MeetingsPage`, since that page's
 * internals (optimistic saves, dnd-kit) have no public-view use. */
export function PublicMeetingsPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { data: bundle, loading, error, silentReload } = useAsync(() => publicApi.getMeetings(club.id), [club.id])
  useSmartPolling(silentReload, 5_000)
  const { dateStyle } = useDateDisplay()
  // Not localStorage-persisted like the authenticated pages' equivalent -- an anonymous, possibly-shared
  // browser has no single viewer's preference to remember.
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
                    <Typography
                      variant="subtitle2"
                      component={RouterLink}
                      to={`/public/${club.id}/meetings/${meeting.id}`}
                      color="text.secondary"
                      gutterBottom
                      sx={{ display: 'inline-block', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                    >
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
