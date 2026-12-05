import LiveTvIcon from '@mui/icons-material/LiveTv'
import MovieIcon from '@mui/icons-material/Movie'
import { Box, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { publicApi } from '../api/public'
import type { PublicMeeting } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { MediaTypeFilterButtons, type MediaTypeFilters } from '../components/MediaTypeFilterButtons'
import { useAsync } from '../hooks/useAsync'
import { useContainerWidth } from '../hooks/useContainerWidth'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useYearTabs } from '../hooks/useYearTabs'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { groupMeetingsByMonth } from '../utils/meetings'
import { balancedColumns, chunkRows } from '../utils/posterGrid'
import { resolveTitle } from '../utils/title'

const POSTER_GRID_GAP = 24

interface PublicPosterCardInfo {
  key: string
  title: string
  posterUrl: string | null
  isEpisode: boolean
}

function cardsFor(meeting: PublicMeeting, club: PublicClubOutletContext['club'], filters: MediaTypeFilters): PublicPosterCardInfo[] {
  const movieCards = filters.showMovies
    ? meeting.movies.map((pick) => ({
        key: pick.movie.id,
        title: resolveTitle(pick.movie, club),
        posterUrl: pick.movie.posterUrl,
        isEpisode: false,
      }))
    : []
  const episodeCards = filters.showEpisodes
    ? meeting.episodes.map((pick) => ({
        key: pick.episode.id,
        title: pick.series ? resolveTitle(pick.series, club) : (pick.episode.title ?? 'Episode'),
        posterUrl: pick.series?.posterUrl ?? null,
        isEpisode: true,
      }))
    : []
  return [...movieCards, ...episodeCards]
}

const MONTH_FORMATTER = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })

/** Read-only counterpart to `CalendarPage` -- same poster-grid math (`balancedColumns`/`chunkRows`, extracted to
 * `utils/posterGrid.ts` for exactly this reuse) and the same movies/episodes toggle (`MediaTypeFilterButtons`,
 * movies-only by default), not persisted to `localStorage` the way the authenticated page's is -- there's no
 * single viewer to remember a preference for on a shared/anonymous public link. No share-image export here,
 * out of scope for the public view. */
export function PublicCalendarPage() {
  const { club } = useOutletContext<PublicClubOutletContext>()
  const { data: bundle, loading, error, silentReload } = useAsync(() => publicApi.getMeetings(club.id), [club.id])
  useSmartPolling(silentReload, 5_000)
  const [gridRef, gridWidth] = useContainerWidth<HTMLDivElement>()
  // Plain state, not persisted -- see PublicMeetingsPage's identical toggle for why.
  const [mediaFilters, setMediaFilters] = useState<MediaTypeFilters>({ showMovies: true, showEpisodes: false })

  const meetings = bundle?.meetings ?? []
  const { years, effectiveYear, itemsForYear, setSelectedYear } = useYearTabs(meetings)
  const months = groupMeetingsByMonth(itemsForYear)

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 2 }}>
        <Typography variant="h5" sx={{ mb: 0 }}>
          Calendar
        </Typography>
        <MediaTypeFilterButtons filters={mediaFilters} onChange={setMediaFilters} />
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
              sx={{ mb: 3 }}
            >
              {years.map((year) => (
                <Tab key={year} value={year} label={year} />
              ))}
            </Tabs>
            <Box ref={gridRef}>
              {months.map(({ month, meetings: monthMeetings }) => {
                const cards = monthMeetings.flatMap((meeting) => cardsFor(meeting, club, mediaFilters))
                if (cards.length === 0) return null
                const columns = balancedColumns(cards.length, gridWidth, POSTER_GRID_GAP)
                const rows = columns ? chunkRows(cards, columns) : [cards]
                return (
                  <Box key={month} sx={{ mb: 4 }}>
                    <Typography variant="h6" sx={{ textAlign: 'center', mb: 2 }}>
                      {MONTH_FORMATTER.format(new Date(`${month}-01T00:00:00`))}
                    </Typography>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: `${POSTER_GRID_GAP}px` }}>
                      {rows.map((row, index) => (
                        <Box key={index} sx={{ display: 'flex', flexWrap: 'wrap', gap: `${POSTER_GRID_GAP}px`, justifyContent: 'center' }}>
                          {row.map((card) => (
                            <Box key={card.key} sx={{ width: 120 }}>
                              {card.posterUrl ? (
                                <Box
                                  component="img"
                                  src={card.posterUrl}
                                  alt=""
                                  sx={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1 }}
                                />
                              ) : (
                                <Box
                                  sx={{
                                    width: '100%',
                                    aspectRatio: '2 / 3',
                                    borderRadius: 1,
                                    bgcolor: 'action.hover',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: 'text.disabled',
                                  }}
                                >
                                  {card.isEpisode ? <LiveTvIcon /> : <MovieIcon />}
                                </Box>
                              )}
                              <Typography variant="body2" sx={{ mt: 0.5, lineHeight: 1.2 }}>
                                {card.title}
                              </Typography>
                            </Box>
                          ))}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          </>
        )}
      </AsyncState>
    </Box>
  )
}
