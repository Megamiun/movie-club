import AddIcon from '@mui/icons-material/Add'
import {
  Alert,
  Box,
  IconButton,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import { episodesApi } from '../api/series'
import { meetingsApi } from '../api/meetings'
import { moviesApi } from '../api/movies'
import { ApiError } from '../api/client'
import { AsyncState } from '../components/AsyncState'
import { GenerateMeetingsDialog } from '../components/GenerateMeetingsDialog'
import { MediaTypeFilterButtons } from '../components/MediaTypeFilterButtons'
import { MemberBadge } from '../components/MemberBadge'
import { WrappedBanner } from '../components/WrappedBanner'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useMeetingYears } from '../hooks/useMeetingYears'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { visibleRatingMembers } from '../utils/members'
import type { MeetingDropData, MeetingTypeFilters, PickDragData } from './meetingsTable/shared'
import { patchPickReview } from './meetingsTable/shared'
import { RatingDisplaySettingsButton } from './meetingsTable/RatingDisplaySettingsButton'
import { MeetingRows } from './meetingsTable/MeetingRows'

const MEETING_TYPE_FILTERS_KEY = 'movieclub.meetingTypeFilters'

function loadMeetingTypeFilters(): MeetingTypeFilters {
  try {
    const parsed = JSON.parse(localStorage.getItem(MEETING_TYPE_FILTERS_KEY) ?? '{}')
    return { showMovies: parsed.showMovies ?? true, showEpisodes: parsed.showEpisodes ?? false }
  } catch {
    return { showMovies: true, showEpisodes: false }
  }
}

export function MeetingsPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const {
    years,
    currentYear,
    effectiveYear,
    setSelectedYear,
    loading: yearsLoading,
    error: yearsError,
    reload: reloadYears,
    silentReload: silentReloadYears,
  } = useMeetingYears(club.id)
  const {
    data: meetings,
    loading,
    error,
    reload,
    silentReload,
    setData: updateMeetings,
  } = useAsync((signal) => meetingsApi.list(club.id, effectiveYear, signal), [club.id, effectiveYear])
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => clubsApi.getRatingScales(club.id),
    [club.id],
  )
  const [generateOpen, setGenerateOpen] = useState(false)
  const [typeFilters, setTypeFilters] = useState(loadMeetingTypeFilters)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [activeDrag, setActiveDrag] = useState<PickDragData | null>(null)
  const [hoveredMeetingId, setHoveredMeetingId] = useState<string | null>(null)

  useSmartPolling(() => {
    silentReload()
    silentReloadScales()
    silentReloadYears()
  }, 5_000)

  useEffect(() => {
    localStorage.setItem(MEETING_TYPE_FILTERS_KEY, JSON.stringify(typeFilters))
  }, [typeFilters])

  // Optimistic. Rollbacks pass [onlyIfCurrent] so a stale one can't overwrite a newer save.
  // `useCallback`-wrapped so `MovieRow`/`EpisodeRow` stay `memo`d.
  const patchMovieReview = useCallback(
    (
      meetingId: string,
      movieId: string,
      memberId: string,
      quality: string | null | undefined,
      sentiment: string | null | undefined,
      onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
    ) => {
      updateMeetings((prev) =>
        patchPickReview(prev, meetingId, memberId, quality, sentiment, onlyIfCurrent, {
          getPicks: (m) => m.movies,
          withPicks: (m, movies) => ({ ...m, movies }),
          matchPick: (p) => p.movie.id === movieId,
          getReviews: (p) => p.reviews,
          withReviews: (p, reviews) => ({ ...p, reviews }),
          createIfMissing: () => ({ movieId, memberId, qualityOptionId: null, sentimentOptionId: null, comment: null }),
        }),
      )
    },
    [updateMeetings],
  )

  const patchEpisodeReview = useCallback(
    (
      meetingId: string,
      episodeId: string,
      memberId: string,
      quality: string | null | undefined,
      sentiment: string | null | undefined,
      onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
    ) => {
      updateMeetings((prev) =>
        patchPickReview(prev, meetingId, memberId, quality, sentiment, onlyIfCurrent, {
          getPicks: (m) => m.episodes,
          withPicks: (m, episodes) => ({ ...m, episodes }),
          matchPick: (p) => p.episode.id === episodeId,
          getReviews: (p) => p.reviews,
          withReviews: (p, reviews) => ({ ...p, reviews }),
          createIfMissing: () => ({
            episodeId,
            memberId,
            qualityOptionId: null,
            sentimentOptionId: null,
            comment: null,
          }),
        }),
      )
    },
    [updateMeetings],
  )

  // Touch needs press-and-hold, since distance alone can't tell a drag from a scroll.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDrag((event.active.data.current as PickDragData | undefined) ?? null)
  }

  const handleDragOver = (event: DragOverEvent) => {
    setHoveredMeetingId((event.over?.data.current as MeetingDropData | undefined)?.meetingId ?? null)
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDrag(null)
    if (!member) return
    setHoveredMeetingId(null)
    const { active, over } = event
    if (!over) return
    const data = active.data.current as PickDragData | undefined
    const targetMeetingId = (over.data.current as MeetingDropData | undefined)?.meetingId
    if (!data || !targetMeetingId || targetMeetingId === data.fromMeetingId) return

    setMoveError(null)
    try {
      if (data.kind === 'movie') {
        await moviesApi.update(String(active.id), { meetingId: targetMeetingId })
      } else {
        await episodesApi.unassignFromMeeting(String(active.id), data.fromMeetingId)
        await episodesApi.assignToMeeting(String(active.id), targetMeetingId)
      }
      silentReload()
    } catch (err) {
      setMoveError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const ratingMembers = visibleRatingMembers(club.members, member !== null)
  const columnCount = 10 + ratingMembers.length
  const meetingsForYear = useMemo(() => meetings ?? [], [meetings])
  const seasonNumbers = useSeasonNumbers(
    meetingsForYear.flatMap((meeting) => meeting.episodes.map((pick) => pick.episode.seasonId)),
  )

  const rowRefs = useRef(new Map<string, HTMLTableRowElement>())
  const focusedYearRef = useRef<number | null>(null)

  // Stable reference so `MeetingRows` can stay `memo`d.
  const registerRow = useCallback((meetingId: string, el: HTMLTableRowElement | null) => {
    if (el) rowRefs.current.set(meetingId, el)
    else rowRefs.current.delete(meetingId)
  }, [])

  useEffect(() => {
    if (effectiveYear !== currentYear) return
    if (meetingsForYear.length === 0) return
    if (focusedYearRef.current === effectiveYear) return
    focusedYearRef.current = effectiveYear

    const today = new Date().toISOString().slice(0, 10)
    const target = meetingsForYear.find((meeting) => meeting.date >= today) ?? meetingsForYear.at(-1)
    const row = target && rowRefs.current.get(target.id)
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [effectiveYear, currentYear, meetingsForYear])

  const addMeetingsButton = member ? (
    <IconButton
      size="small"
      title="Generate meetings"
      onClick={() => setGenerateOpen(true)}
      sx={{ color: 'text.secondary' }}
    >
      <AddIcon sx={{ fontSize: '1.125rem' }} />
    </IconButton>
  ) : null

  return (
    <Box>
      {member && <WrappedBanner clubId={club.id} />}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="h5" gutterBottom sx={{ mb: 0 }}>
          Meetings
        </Typography>
        <RatingDisplaySettingsButton />
        <MediaTypeFilterButtons filters={typeFilters} onChange={setTypeFilters} />
      </Stack>

      {moveError && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setMoveError(null)}>
          {moveError}
        </Alert>
      )}

      <AsyncState loading={(loading && meetings === null) || yearsLoading} error={error ?? yearsError}>
        {years.length === 0 ? (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            {addMeetingsButton}
            <Typography color="text.secondary">No meetings yet.</Typography>
          </Stack>
        ) : (
          <>
            <Stack
              direction="row"
              spacing={1}
              sx={{
                alignItems: 'center',
                position: 'sticky',
                top: 48,
                zIndex: 1,
                bgcolor: 'background.default',
                pt: 2,
                pb: 2,
              }}
            >
              {addMeetingsButton}
              <Tabs
                value={effectiveYear}
                onChange={(_, year) => setSelectedYear(year)}
                variant="scrollable"
                scrollButtons="auto"
                allowScrollButtonsMobile
                sx={{ minWidth: 0, flex: 1 }}
              >
                {years.map((year) => (
                  <Tab key={year} value={year} label={year} />
                ))}
              </Tabs>
            </Stack>
            <DndContext
              sensors={sensors}
              collisionDetection={pointerWithin}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
            >
              <TableContainer component={Paper} variant="outlined">
                <Table
                  size="small"
                  sx={{ '& .MuiTableCell-root': { py: 0.35, px: 1, fontSize: '0.8125rem', borderBottom: 0 } }}
                >
                  <TableHead>
                    <TableRow
                      sx={{
                        '& .MuiTableCell-root': {
                          py: 0.5,
                          fontWeight: 600,
                          fontSize: '0.75rem',
                          color: 'text.secondary',
                          bgcolor: 'action.hover',
                        },
                      }}
                    >
                      <TableCell width={28} />
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>Date</TableCell>
                      <TableCell width={36}>By</TableCell>
                      <TableCell>Title</TableCell>
                      {ratingMembers.map((m) => (
                        <TableCell key={m.memberId} align="center" sx={{ px: 0.5 }}>
                          <Tooltip title={`Ratings by ${m.name}`}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                              <MemberBadge member={m} />
                            </Box>
                          </Tooltip>
                        </TableCell>
                      ))}
                      <TableCell>Year</TableCell>
                      <TableCell>Director / Creator</TableCell>
                      <TableCell align="right">Runtime</TableCell>
                      <TableCell>Genre</TableCell>
                      <TableCell>Country</TableCell>
                      <TableCell>IMDb</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {meetingsForYear.map((meeting) => (
                      <MeetingRows
                        key={meeting.id}
                        meeting={meeting}
                        club={club}
                        scales={scales ?? []}
                        myMemberId={member?.id ?? null}
                        columnCount={columnCount}
                        seasonNumbers={seasonNumbers}
                        typeFilters={typeFilters}
                        isHovered={hoveredMeetingId === meeting.id}
                        onMovieRate={patchMovieReview}
                        onEpisodeRate={patchEpisodeReview}
                        registerRow={registerRow}
                      />
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <DragOverlay>
                {activeDrag && (
                  <Paper elevation={3} sx={{ px: 1.5, py: 0.75, fontSize: '0.8125rem', fontWeight: 600 }}>
                    {activeDrag.label}
                  </Paper>
                )}
              </DragOverlay>
            </DndContext>
          </>
        )}
      </AsyncState>

      {generateOpen && (
        <GenerateMeetingsDialog
          clubId={club.id}
          members={club.members}
          onClose={() => setGenerateOpen(false)}
          onCreated={(year) => {
            setSelectedYear(year)
            reloadYears()
            reload()
          }}
        />
      )}
    </Box>
  )
}
