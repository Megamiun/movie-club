import AddIcon from '@mui/icons-material/Add'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import TuneIcon from '@mui/icons-material/Tune'
import {
  Alert,
  Box,
  Button,
  IconButton,
  Link,
  Paper,
  Popover,
  Slider,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useForkRef } from '@mui/material/utils'
import { Fragment, memo, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import { episodesApi } from '../api/series'
import { meetingsApi } from '../api/meetings'
import { moviesApi } from '../api/movies'
import { ApiError } from '../api/client'
import type { MeetingEpisodePick, MeetingMoviePick, MeetingWithPicks, RatingScale, Series } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { CountryFlags } from '../components/CountryFlags'
import { ImdbLink } from '../components/ImdbLink'
import { InlineRatingEditor } from '../components/InlineRatingEditor'
import { MemberAutocomplete } from '../components/MemberAutocomplete'
import { MediaTypeFilterButtons } from '../components/MediaTypeFilterButtons'
import { MemberBadge } from '../components/MemberBadge'
import { TruncatedList } from '../components/TruncatedList'
import { useAuth } from '../auth/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { useMeetingYears } from '../hooks/useMeetingYears'
import { useSeasonNumbers, type SeasonCodeInfo } from '../hooks/useSeasonNumbers'
import { useTranslations } from '../hooks/useTranslations'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { useRatingDisplay, type RatingFillWith } from '../settings/RatingDisplayContext'
import { formatMeetingDate, isCurrentWeek } from '../utils/date'
import { formatDuration } from '../utils/duration'
import { episodeCode } from '../utils/episode'
import { memberName } from '../utils/members'
import { ratingLabel } from '../utils/rating'
import { needsTranslations, resolveTitle } from '../utils/title'

/** Data every draggable pick row carries -- [label] is precomputed at render time (the row already resolves its
 * own display title/code) so `DragOverlay` doesn't need a second lookup by id at the page level. */
interface PickDragData {
  kind: 'movie' | 'episode'
  fromMeetingId: string
  label: string
}

/** Every row within a meeting's block (the header row and each of its picks) registers as its own droppable, all
 * sharing the same [meetingId] -- reproduces the old native-DnD behavior of "drop anywhere within this meeting's
 * rows", not just its header. */
interface MeetingDropData {
  meetingId: string
}

/** Which pick types show in the meetings table (the club's default landing tab) -- a personal display preference
 * like `RatingDisplayContext` (persisted to `localStorage`, not club data), but plain component state rather than
 * a shared context since nothing outside this page's own component tree needs it. Movies default to shown,
 * episodes default to hidden -- movies are what most members land on this page to check first; anyone who also
 * follows series can turn episodes back on and the choice persists. */
const MEETING_TYPE_FILTERS_KEY = 'movieclub.meetingTypeFilters'

/** Renders a meeting's date in a monospace font with tabular digits, so the day/month/year segments of every row
 * line up vertically like separate columns (combined with `formatMeetingDate`'s zero-padded day) even though each
 * is really just one text string per cell, not an actual multi-column layout. Uses each OS's own UI monospace font
 * (`ui-monospace` -- SF Mono/Cascadia Mono/etc.) rather than the bare `monospace` keyword, which browsers map to an
 * old-style typewriter face (Courier New) that reads as visually jarring next to the rest of the app's sans-serif
 * UI text -- no new font asset to load, every platform already ships its own UI monospace face. */
const DATE_TEXT_SX = {
  fontFamily: 'ui-monospace, "SF Mono", "Cascadia Mono", "Segoe UI Mono", Consolas, "Liberation Mono", monospace',
  fontVariantNumeric: 'tabular-nums',
} as const

interface MeetingTypeFilters {
  showMovies: boolean
  showEpisodes: boolean
}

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
    years, currentYear, effectiveYear, setSelectedYear,
    loading: yearsLoading, error: yearsError, reload: reloadYears, silentReload: silentReloadYears,
  } = useMeetingYears(club.id)
  const { data: meetings, loading, error, reload, silentReload, setData: updateMeetings } =
    useAsync(() => meetingsApi.list(club.id, effectiveYear), [club.id, effectiveYear])
  const { data: scales, silentReload: silentReloadScales } = useAsync(() => clubsApi.getRatingScales(club.id), [club.id])
  const [date, setDate] = useState('')
  const [assignedMemberId, setAssignedMemberId] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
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

  // Optimistic rating saves -- patches the one review that changed directly in local state instead of waiting on
  // a save-then-refetch round trip (which used to refetch the club's *entire* meeting history just to show one
  // cell's new value). `handleSaveRating` in `MovieRow`/`EpisodeRow` calls these before awaiting the actual PUT,
  // then calls them again to roll back on failure -- passing [onlyIfCurrent] on that rollback call so it's a
  // no-op if a second, already-succeeded concurrent save (e.g. sentiment saved while quality's request was still
  // in flight) has since moved the review away from what this call itself wrote; unconditionally restoring a
  // captured "previous" snapshot would otherwise clobber that second save's result.
  // Both patch functions locate their target meeting/pick with `findIndex` and replace just that one slot in a
  // copy of the two arrays involved, instead of `.map()`ing (and allocating a callback result for) every meeting
  // and every pick in the club on every single rating click -- the club's full history is otherwise untouched.
  // Wrapped in `useCallback` (stable as long as `updateMeetings` is, which `useAsync.setData` already guarantees)
  // so `MovieRow`/`EpisodeRow` below can be `memo`d without a fresh `onRate` reference defeating it on every
  // `MeetingsPage` render.
  const patchMovieReview = useCallback((
    meetingId: string, movieId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => {
    updateMeetings((prev) => patchPickReview(prev, meetingId, memberId, quality, sentiment, onlyIfCurrent, {
      getPicks: (m) => m.movies,
      withPicks: (m, movies) => ({ ...m, movies }),
      matchPick: (p) => p.movie.id === movieId,
      getReviews: (p) => p.reviews,
      withReviews: (p, reviews) => ({ ...p, reviews }),
      createIfMissing: () => ({ movieId, memberId, qualityOptionId: null, sentimentOptionId: null, comment: null }),
    }))
  }, [updateMeetings])

  const patchEpisodeReview = useCallback((
    meetingId: string, episodeId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => {
    updateMeetings((prev) => patchPickReview(prev, meetingId, memberId, quality, sentiment, onlyIfCurrent, {
      getPicks: (m) => m.episodes,
      withPicks: (m, episodes) => ({ ...m, episodes }),
      matchPick: (p) => p.episode.id === episodeId,
      getReviews: (p) => p.reviews,
      withReviews: (p, reviews) => ({ ...p, reviews }),
      createIfMissing: () => ({ episodeId, memberId, qualityOptionId: null, sentimentOptionId: null, comment: null }),
    }))
  }, [updateMeetings])

  // PointerSensor (mouse/trackpad) needs some movement before a drag starts, so a plain click on a rating cell,
  // link, or button inside the row still passes through untouched. TouchSensor uses a short press-and-hold delay
  // instead of a distance threshold -- on touch, distance alone can't tell a drag apart from a scroll gesture in
  // time, but a delay can (a real drag holds still first; a scroll swipes immediately).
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

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitError(null)
    try {
      await meetingsApi.create(club.id, date, assignedMemberId ?? undefined)
      setSelectedYear(Number(date.slice(0, 4)))
      reloadYears()
      setDate('')
      setAssignedMemberId(null)
      reload()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const columnCount = 11 + club.members.length
  const meetingsForYear = meetings ?? []
  const seasonNumbers = useSeasonNumbers(meetingsForYear.flatMap((meeting) => meeting.episodes.map((pick) => pick.episode.seasonId)))

  const rowRefs = useRef(new Map<string, HTMLTableRowElement>())
  const focusedYearRef = useRef<number | null>(null)

  // Stable across renders (unlike an inline closure recreated per meeting on every `MeetingsPage` render) so
  // `MeetingRows` can be `memo`d -- a fresh `registerRow` reference every render would otherwise defeat that
  // memoization for every single row regardless of whether anything it actually depends on changed.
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

  return (
    <Box>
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

      <AsyncState loading={loading || yearsLoading} error={error ?? yearsError}>
        {years.length === 0 ? (
          <Typography color="text.secondary">No meetings yet.</Typography>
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
            <DndContext
              sensors={sensors}
              collisionDetection={pointerWithin}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
            >
              <TableContainer component={Paper} variant="outlined">
                <Table size="small" sx={{ '& .MuiTableCell-root': { py: 0.35, px: 1, fontSize: '0.8125rem' } }}>
                  <TableHead>
                    <TableRow sx={{ '& .MuiTableCell-root': { py: 0.5, fontWeight: 600, fontSize: '0.75rem', color: 'text.secondary', bgcolor: 'action.hover' } }}>
                      <TableCell width={28} />
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>Date</TableCell>
                      <TableCell width={36}>By</TableCell>
                      <TableCell>Title</TableCell>
                      {club.members.map((m) => (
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
                      <TableCell width={36} />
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

      <Box component="form" onSubmit={handleCreate} sx={{ mt: 3 }}>
        <Typography variant="subtitle1" gutterBottom>
          New meeting
        </Typography>
        {submitError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {submitError}
          </Alert>
        )}
        <Stack direction="row" spacing={1}>
          <TextField
            label="Date"
            type="date"
            size="small"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            required
          />
          <MemberAutocomplete
            members={club.members}
            value={assignedMemberId}
            onChange={setAssignedMemberId}
            label="Assigned member (optional)"
          />
          <Button type="submit" variant="contained" startIcon={<AddIcon />}>
            Create
          </Button>
        </Stack>
      </Box>
    </Box>
  )
}

function RatingDisplaySettingsButton() {
  const { gradientPercent, fillWith, setGradientPercent, setFillWith } = useRatingDisplay()
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)

  return (
    <>
      <IconButton size="small" onClick={(e) => setAnchorEl(e.currentTarget)} title="Rating display settings">
        <TuneIcon fontSize="small" />
      </IconButton>
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Stack spacing={2} sx={{ p: 2, width: 300, maxWidth: 'calc(100vw - 32px)' }}>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Gradient blend ({gradientPercent}%)
            </Typography>
            <Slider
              size="small"
              value={gradientPercent}
              onChange={(_, value) => setGradientPercent(value as number)}
              min={0}
              max={50}
              step={5}
              marks
            />
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              Fill with
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              fullWidth
              value={fillWith}
              onChange={(_, value: RatingFillWith | null) => value && setFillWith(value)}
            >
              <ToggleButton value="number">Number</ToggleButton>
              <ToggleButton value="description">Description</ToggleButton>
              <ToggleButton value="initials">Initials</ToggleButton>
              <ToggleButton value="none">No text</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Stack>
      </Popover>
    </>
  )
}


/** Row background for a meeting that falls in the current calendar week (see `isCurrentWeek`) -- a whole-row
 * tint rather than a separate icon badge, so it reads as "this one" at a glance without adding a new element.
 * `action.focus` is MUI's own token for exactly this kind of subtle, non-interactive emphasis, distinct from
 * `action.selected`/`action.hover` (which still win when both apply, since an active hover is more pressing than
 * a static "this week" marker). There's no server-side "current meeting" concept, so this is purely a
 * client-side date comparison recomputed on every render. */
function currentWeekBg(isThisWeek: boolean, isHovered: boolean) {
  if (isHovered) return 'action.selected'
  return isThisWeek ? 'action.focus' : undefined
}

/** A meeting's header row is always a drop target (even for an empty meeting with no pick rows of its own to
 * double as one) -- registers its own [useDroppable] rather than relying on a pick row being present. */
function MeetingDropRow({
  meeting,
  columnCount,
  isHovered,
  hasAnyPicks,
  hasVisiblePicks,
  club,
  registerRow,
}: {
  meeting: MeetingWithPicks
  columnCount: number
  isHovered: boolean
  hasAnyPicks: boolean
  hasVisiblePicks: boolean
  club: ClubOutletContext['club']
  registerRow: (el: HTMLTableRowElement | null) => void
}) {
  const { setNodeRef } = useDroppable({ id: `drop-${meeting.id}-header`, data: { meetingId: meeting.id } satisfies MeetingDropData })
  const rowRef = useForkRef(setNodeRef, registerRow)
  const { dateStyle } = useDateDisplay()

  return (
    <TableRow
      ref={rowRef}
      sx={{ '& td': { bgcolor: currentWeekBg(isCurrentWeek(meeting.date), isHovered) ?? 'action.hover', fontWeight: 600 } }}
    >
      <TableCell width={28} />
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        <Link component={RouterLink} to={`/meetings/${meeting.id}`} underline="hover" color="inherit" sx={DATE_TEXT_SX}>
          {formatMeetingDate(meeting.date, dateStyle)}
        </Link>
      </TableCell>
      <TableCell colSpan={columnCount - 2}>
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400 }}>
          {meeting.assignedMemberId ? memberName(club.members, meeting.assignedMemberId) : 'Shared / merged'}
          {hasAnyPicks && !hasVisiblePicks && ' · Hidden by filters'}
        </Typography>
      </TableCell>
    </TableRow>
  )
}

// `memo`d -- effective as long as its callers (`onMovieRate`/`onEpisodeRate`/`registerRow`) hand it stable
// references, which `MeetingsPage` now does via `useCallback`, so a rating change in one meeting no longer forces
// every other meeting's rows to re-render too.
function SeriesTitle({ series, club }: { series: Series; club: ClubOutletContext['club'] }) {
  const translations = useTranslations('series', series.id, series.translations, needsTranslations(series, club))
  return <>{resolveTitle({ ...series, translations }, club)}</>
}

const MeetingRows = memo(function MeetingRows({
  meeting,
  club,
  scales,
  myMemberId,
  columnCount,
  seasonNumbers,
  typeFilters,
  isHovered,
  onMovieRate,
  onEpisodeRate,
  registerRow,
}: {
  meeting: MeetingWithPicks
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  columnCount: number
  seasonNumbers: Map<string, SeasonCodeInfo> | null
  typeFilters: MeetingTypeFilters
  isHovered: boolean
  onMovieRate: (meetingId: string, movieId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined, onlyIfCurrent?: { quality?: string | null; sentiment?: string | null }) => void
  onEpisodeRate: (meetingId: string, episodeId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined, onlyIfCurrent?: { quality?: string | null; sentiment?: string | null }) => void
  registerRow: (meetingId: string, el: HTMLTableRowElement | null) => void
}) {
  const hasAnyPicks = meeting.movies.length > 0 || meeting.episodes.length > 0
  const visibleMovies = typeFilters.showMovies ? meeting.movies : []
  const visibleEpisodeGroups = typeFilters.showEpisodes ? groupEpisodesBySeries(meeting.episodes) : []
  const hasVisiblePicks = visibleMovies.length > 0 || visibleEpisodeGroups.length > 0

  // No separate header row once a meeting has anything visible to show -- the date rides along on the block's own
  // first line instead (the first movie row, or the first episode group's series-label row, or -- the rare case of
  // an episode with no resolved series to hang a label row off of -- the first episode row itself). A meeting with
  // nothing visible (no picks at all, or everything filtered out) still needs `MeetingDropRow`: it's the only row
  // that exists to say so, and the only drop target left once there's no pick row to double as one.
  const firstGroupHasLabelRow = visibleMovies.length === 0 && Boolean(visibleEpisodeGroups[0]?.series)
  const { dateStyle } = useDateDisplay()
  const formattedDate = formatMeetingDate(meeting.date, dateStyle)
  const thisWeek = isCurrentWeek(meeting.date)
  const blockHeader = { date: formattedDate, isThisWeek: thisWeek, isHovered }

  return (
    <Fragment>
      {hasVisiblePicks ? (
        firstGroupHasLabelRow && (
          <TableRow
            ref={(el: HTMLTableRowElement | null) => registerRow(meeting.id, el)}
            sx={{ borderTop: '2px solid', borderTopColor: 'divider', bgcolor: currentWeekBg(thisWeek, isHovered) }}
          >
            <TableCell width={28} sx={{ border: 0, pb: 0 }} />
            <TableCell sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0, whiteSpace: 'nowrap' }}>
              <Link component={RouterLink} to={`/meetings/${meeting.id}`} underline="hover" color="inherit" sx={DATE_TEXT_SX}>
                {formattedDate}
              </Link>
            </TableCell>
            <TableCell colSpan={columnCount - 2} sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0 }}>
              <SeriesTitle series={visibleEpisodeGroups[0].series!} club={club} />
            </TableCell>
          </TableRow>
        )
      ) : (
        <MeetingDropRow
          meeting={meeting}
          columnCount={columnCount}
          isHovered={isHovered}
          hasAnyPicks={hasAnyPicks}
          hasVisiblePicks={hasVisiblePicks}
          club={club}
          registerRow={(el) => registerRow(meeting.id, el)}
        />
      )}
      {visibleMovies.map((pick, index) => (
        <MovieRow
          key={pick.movie.id}
          pick={pick}
          club={club}
          scales={scales}
          myMemberId={myMemberId}
          meetingId={meeting.id}
          onRate={onMovieRate}
          blockHeader={index === 0 ? blockHeader : undefined}
          registerRow={index === 0 ? (el) => registerRow(meeting.id, el) : undefined}
        />
      ))}
      {visibleEpisodeGroups.map((group, groupIndex) => (
        <Fragment key={group.series?.id ?? group.picks[0].episode.id}>
          {group.series && !(groupIndex === 0 && firstGroupHasLabelRow) && (
            <TableRow>
              <TableCell colSpan={columnCount} sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0 }}>
                <SeriesTitle series={group.series} club={club} />
              </TableCell>
            </TableRow>
          )}
          {group.picks.map((pick, pickIndex) => {
            const isFirstOverall = visibleMovies.length === 0 && groupIndex === 0 && pickIndex === 0 && !firstGroupHasLabelRow
            return (
              <EpisodeRow
                key={pick.episode.id}
                pick={pick}
                club={club}
                scales={scales}
                myMemberId={myMemberId}
                meetingId={meeting.id}
                seasonCode={seasonNumbers?.get(pick.episode.seasonId)}
                onRate={onEpisodeRate}
                blockHeader={isFirstOverall ? blockHeader : undefined}
                registerRow={isFirstOverall ? (el) => registerRow(meeting.id, el) : undefined}
              />
            )
          })}
        </Fragment>
      ))}
    </Fragment>
  )
})

/** True when [onlyIfCurrent] is absent (no guard requested), or when [memberId]'s review in [reviews] still has
 * exactly the quality/sentiment values named in it -- the guard a rollback uses to check "did a second save
 * change this since I wrote it?" before restoring a stale snapshot over top of it. Only the field(s) actually
 * present as a key in [onlyIfCurrent] are checked -- `rateQuality`/`rateSentiment` each touch exactly one field,
 * so a quality-only rollback must not also demand sentiment still match, or it would spuriously refuse to roll
 * back after an unrelated, already-succeeded sentiment save. */
function matchesCurrent<R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }>(
  reviews: R[],
  memberId: string,
  onlyIfCurrent: { quality?: string | null; sentiment?: string | null } | undefined,
): boolean {
  if (!onlyIfCurrent) return true
  const current = reviews.find((r) => r.memberId === memberId)
  if ('quality' in onlyIfCurrent && (current?.qualityOptionId ?? null) !== onlyIfCurrent.quality) return false
  if ('sentiment' in onlyIfCurrent && (current?.sentimentOptionId ?? null) !== onlyIfCurrent.sentiment) return false
  return true
}

/** Replaces [memberId]'s review in [reviews] (preserving its other fields, e.g. `comment`) if one already exists,
 * otherwise appends a new one built from [createIfMissing] -- shared by `patchMovieReview`/`patchEpisodeReview`,
 * generic over `MovieReview`/`EpisodeReview` since they're identical shapes apart from the foreign-key field name.
 * `quality`/`sentiment` are `undefined` when that field wasn't touched by this call (left as-is on an existing
 * review) versus `null` when it was explicitly cleared -- `rateQuality`/`rateSentiment` each only ever pass one
 * of the two. */
function upsertReview<R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }>(
  reviews: R[],
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  createIfMissing: () => R,
): R[] {
  if (!reviews.some((r) => r.memberId === memberId)) {
    return [...reviews, { ...createIfMissing(), qualityOptionId: quality ?? null, sentimentOptionId: sentiment ?? null }]
  }
  return reviews.map((r) => {
    if (r.memberId !== memberId) return r
    return {
      ...r,
      qualityOptionId: quality === undefined ? r.qualityOptionId : quality,
      sentimentOptionId: sentiment === undefined ? r.sentimentOptionId : sentiment,
    }
  })
}

/** Shared shell for `patchMovieReview`/`patchEpisodeReview` -- both were identical apart from which collection
 * (`movies`/`episodes`) and pick-id field they read/write, so this takes those as accessor callbacks instead of
 * duplicating the `findIndex`/`matchesCurrent`/`upsertReview` wiring twice. */
function patchPickReview<P, R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }>(
  prev: MeetingWithPicks[] | null,
  meetingId: string,
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  onlyIfCurrent: { quality?: string | null; sentiment?: string | null } | undefined,
  accessors: {
    getPicks: (meeting: MeetingWithPicks) => P[]
    withPicks: (meeting: MeetingWithPicks, picks: P[]) => MeetingWithPicks
    matchPick: (pick: P) => boolean
    getReviews: (pick: P) => R[]
    withReviews: (pick: P, reviews: R[]) => P
    createIfMissing: () => R
  },
): MeetingWithPicks[] | null {
  if (!prev) return prev
  const meetingIndex = prev.findIndex((m) => m.id === meetingId)
  if (meetingIndex === -1) return prev
  const meeting = prev[meetingIndex]
  const picks = accessors.getPicks(meeting)
  const pickIndex = picks.findIndex(accessors.matchPick)
  if (pickIndex === -1 || !matchesCurrent(accessors.getReviews(picks[pickIndex]), memberId, onlyIfCurrent)) return prev

  const nextPicks = [...picks]
  const nextReviews = upsertReview(accessors.getReviews(nextPicks[pickIndex]), memberId, quality, sentiment, accessors.createIfMissing)
  nextPicks[pickIndex] = accessors.withReviews(nextPicks[pickIndex], nextReviews)
  const next = [...prev]
  next[meetingIndex] = accessors.withPicks(meeting, nextPicks)
  return next
}

function groupEpisodesBySeries(episodes: MeetingEpisodePick[]) {
  const order: (string | null)[] = []
  const bySeriesId = new Map<string | null, { series: Series | null; picks: MeetingEpisodePick[] }>()
  for (const pick of episodes) {
    const key = pick.series?.id ?? null
    if (!bySeriesId.has(key)) {
      bySeriesId.set(key, { series: pick.series, picks: [] })
      order.push(key)
    }
    bySeriesId.get(key)!.picks.push(pick)
  }
  return order.map((key) => bySeriesId.get(key)!)
}

// `memo`d together with `patchMovieReview`/`patchEpisodeReview` being wrapped in `useCallback` above -- a rating
// click now only replaces the one changed pick's object reference (see the `findIndex`-based patch functions), so
// every other row's props stay referentially stable and `memo` actually skips re-rendering them, instead of just
// preserving references that nothing then checks.
const MovieRow = memo(function MovieRow({
  pick,
  club,
  scales,
  myMemberId,
  meetingId,
  onRate,
  blockHeader,
  registerRow,
}: {
  pick: MeetingMoviePick
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  meetingId: string
  onRate: (meetingId: string, movieId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined, onlyIfCurrent?: { quality?: string | null; sentiment?: string | null }) => void
  blockHeader?: { date: string; isThisWeek: boolean; isHovered: boolean }
  registerRow?: (el: HTMLTableRowElement | null) => void
}) {
  const { movie } = pick
  const [error, setError] = useState<string | null>(null)
  const translations = useTranslations('movie', movie.id, movie.translations, needsTranslations(movie, club))
  const title = resolveTitle({ ...movie, translations }, club)
  const dragData: PickDragData = { kind: 'movie', fromMeetingId: meetingId, label: title }
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({ id: movie.id, data: dragData })
  const { setNodeRef: setDroppableRef } = useDroppable({ id: `drop-${meetingId}-movie-${movie.id}`, data: { meetingId } satisfies MeetingDropData })
  const rowRef = useForkRef(setDraggableRef, setDroppableRef, registerRow)
  // Computed once and shared by both handlers below, rather than each re-scanning `pick.reviews` for the same
  // member's own review -- the row already renders every member's review via its own per-cell `find()` further
  // down, but that one can't be reused here since it runs per member in a loop, not once for `myMemberId` alone.
  const myReview = pick.reviews.find((r) => r.memberId === myMemberId)

  // Optimistic: patches the review locally before the request even fires, so the box updates instantly instead of
  // waiting on a save-then-refetch round trip. [targetMemberId] is whichever column was clicked -- any club
  // member may now correct any other member's quality/sentiment pick (see InlineRatingEditor's own doc comment),
  // so this is no longer always `myMemberId`. Quality and sentiment save independently via their own PATCH
  // endpoint -- unlike the old combined PUT, neither call touches the other field or `comment`, so there's
  // nothing to echo back to avoid clobbering them.
  const handleSaveQuality = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.qualityOptionId ?? null
    setError(null)
    onRate(meetingId, movie.id, targetMemberId, optionId, undefined)
    try {
      await moviesApi.rateQuality(movie.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, movie.id, targetMemberId, previous, undefined, { quality: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveSentiment = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.sentimentOptionId ?? null
    setError(null)
    onRate(meetingId, movie.id, targetMemberId, undefined, optionId)
    try {
      await moviesApi.rateSentiment(movie.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, movie.id, targetMemberId, undefined, previous, { sentiment: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Not optimistic (unlike quality/sentiment above) -- comment isn't rendered anywhere in this compact box, so
  // there's no local slot to patch; the next 5s poll picks up the saved value like any other background refresh.
  // Comment has no dedicated endpoint (same gap as MovieSection.tsx), so this goes through the combined PUT,
  // passing the viewer's *current* quality/sentiment back through unchanged to avoid clobbering them.
  const handleSaveComment = async (comment: string | null) => {
    if (!myMemberId) return
    await moviesApi.rate(movie.id, myReview?.qualityOptionId ?? undefined, myReview?.sentimentOptionId ?? undefined, comment ?? undefined)
  }

  return (
    <TableRow
      ref={rowRef}
      sx={{
        opacity: isDragging ? 0.4 : 1,
        ...(blockHeader && {
          '& td': { borderTop: '2px solid', borderTopColor: 'divider' },
          bgcolor: currentWeekBg(blockHeader.isThisWeek, blockHeader.isHovered),
        }),
      }}
    >
      <TableCell sx={{ p: 0 }}>
        <Box
          {...attributes}
          {...listeners}
          sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none', color: 'text.disabled' }}
          title="Drag to move"
        >
          <DragIndicatorIcon fontSize="small" />
        </Box>
      </TableCell>
      <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
        {blockHeader && (
          <Link
            component={RouterLink}
            to={`/meetings/${meetingId}`}
            underline="hover"
            color="inherit"
            onClick={(e) => e.stopPropagation()}
            sx={DATE_TEXT_SX}
          >
            {blockHeader.date}
          </Link>
        )}
      </TableCell>
      <TableCell>
        <MemberBadge member={club.members.find((m) => m.memberId === movie.chosenById)} />
      </TableCell>
      <TableCell>
        <Link
          component={RouterLink}
          to={`/meetings/${meetingId}`}
          underline="hover"
          color="inherit"
          onClick={(e) => e.stopPropagation()}
        >
          {title}
        </Link>
        <ImdbLink imdbId={movie.imdbId} />
        {error && (
          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
            {error}
          </Typography>
        )}
      </TableCell>
      {club.members.map((clubMember) => {
        const review = pick.reviews.find((r) => r.memberId === clubMember.memberId)
        return (
          <TableCell key={clubMember.memberId}>
            <InlineRatingEditor
              scales={scales}
              memberName={clubMember.name}
              memberColor={clubMember.color}
              qualityOptionId={review?.qualityOptionId ?? null}
              sentimentOptionId={review?.sentimentOptionId ?? null}
              editable={Boolean(myMemberId)}
              commentEditable={clubMember.memberId === myMemberId}
              onSaveQuality={(optionId) => handleSaveQuality(clubMember.memberId, optionId)}
              onSaveSentiment={(optionId) => handleSaveSentiment(clubMember.memberId, optionId)}
              initialComment={review?.comment}
              onSaveComment={handleSaveComment}
            />
          </TableCell>
        )
      })}
      <TableCell>{movie.year ?? '—'}</TableCell>
      <TableCell>
        {movie.director ? (
          movie.directorImdbId ? (
            <ImdbLink imdbId={movie.directorImdbId} kind="name" variant="text">
              {movie.director}
            </ImdbLink>
          ) : movie.director
        ) : '—' }
      </TableCell>
      <TableCell align="right">{movie.runtimeMinutes ? formatDuration(movie.runtimeMinutes) : '—'}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}><TruncatedList items={movie.genre ?? []} maxChars={20} /></TableCell>
      <TableCell><CountryFlags codes={movie.originCountry} /></TableCell>
      <TableCell>{ratingLabel(movie) ?? '—'}</TableCell>
      <TableCell align="center"><WatchLinkCell href={movie.watchLink} /></TableCell>
    </TableRow>
  )
})

const EpisodeRow = memo(function EpisodeRow({
  pick,
  club,
  scales,
  myMemberId,
  meetingId,
  seasonCode,
  onRate,
  blockHeader,
  registerRow,
}: {
  pick: MeetingEpisodePick
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  meetingId: string
  seasonCode: SeasonCodeInfo | undefined
  onRate: (meetingId: string, episodeId: string, memberId: string, quality: string | null | undefined, sentiment: string | null | undefined, onlyIfCurrent?: { quality?: string | null; sentiment?: string | null }) => void
  blockHeader?: { date: string; isThisWeek: boolean; isHovered: boolean }
  registerRow?: (el: HTMLTableRowElement | null) => void
}) {
  const { episode, series } = pick
  const [error, setError] = useState<string | null>(null)
  const label = `${episodeCode(seasonCode?.number, episode.number, seasonCode?.seasonDigits, seasonCode?.episodeDigits)}${episode.title ? ` - ${episode.title}` : ''}`
  const dragData: PickDragData = { kind: 'episode', fromMeetingId: meetingId, label }
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({ id: episode.id, data: dragData })
  const { setNodeRef: setDroppableRef } = useDroppable({ id: `drop-${meetingId}-episode-${episode.id}`, data: { meetingId } satisfies MeetingDropData })
  const rowRef = useForkRef(setDraggableRef, setDroppableRef, registerRow)
  // See `MovieRow`'s own `myReview` above -- shared by both handlers below instead of each re-scanning `pick.reviews`.
  const myReview = pick.reviews.find((r) => r.memberId === myMemberId)

  // Optimistic -- see `MovieRow.handleSaveQuality`/`handleSaveSentiment` above for the rationale; same shape,
  // including [targetMemberId] being whichever column was clicked, not always the viewer's own.
  const handleSaveQuality = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.qualityOptionId ?? null
    setError(null)
    onRate(meetingId, episode.id, targetMemberId, optionId, undefined)
    try {
      await episodesApi.rateQuality(episode.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, episode.id, targetMemberId, previous, undefined, { quality: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveSentiment = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.sentimentOptionId ?? null
    setError(null)
    onRate(meetingId, episode.id, targetMemberId, undefined, optionId)
    try {
      await episodesApi.rateSentiment(episode.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, episode.id, targetMemberId, undefined, previous, { sentiment: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // See `MovieRow.handleSaveComment` above -- same shape/rationale.
  const handleSaveComment = async (comment: string | null) => {
    if (!myMemberId) return
    await episodesApi.rate(episode.id, myReview?.qualityOptionId ?? undefined, myReview?.sentimentOptionId ?? undefined, comment ?? undefined)
  }

  const rating = ratingLabel(episode)
  const displayYear = episode.airDate ? episode.airDate.slice(0, 4) : (series?.year ?? null)

  return (
    <TableRow
      ref={rowRef}
      sx={{
        opacity: isDragging ? 0.4 : 1,
        ...(blockHeader && {
          '& td': { borderTop: '2px solid', borderTopColor: 'divider' },
          bgcolor: currentWeekBg(blockHeader.isThisWeek, blockHeader.isHovered),
        }),
      }}
    >
      <TableCell sx={{ p: 0 }}>
        <Box
          {...attributes}
          {...listeners}
          sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none', color: 'text.disabled' }}
          title="Drag to move"
        >
          <DragIndicatorIcon fontSize="small" />
        </Box>
      </TableCell>
      <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
        {blockHeader && (
          <Link
            component={RouterLink}
            to={`/meetings/${meetingId}`}
            underline="hover"
            color="inherit"
            onClick={(e) => e.stopPropagation()}
            sx={DATE_TEXT_SX}
          >
            {blockHeader.date}
          </Link>
        )}
      </TableCell>
      <TableCell>
        {series ? <MemberBadge member={club.members.find((m) => m.memberId === series.chosenById)} /> : '—'}
      </TableCell>
      <TableCell>
        <Link
          component={RouterLink}
          to={`/meetings/${meetingId}`}
          underline="hover"
          color="inherit"
          onClick={(e) => e.stopPropagation()}
        >
          {label}
        </Link>
        {episode.imdbId && <ImdbLink imdbId={episode.imdbId} />}
        {error && (
          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
            {error}
          </Typography>
        )}
      </TableCell>
      {club.members.map((clubMember) => {
        const review = pick.reviews.find((r) => r.memberId === clubMember.memberId)
        return (
          <TableCell key={clubMember.memberId}>
            <InlineRatingEditor
              scales={scales}
              memberName={clubMember.name}
              memberColor={clubMember.color}
              qualityOptionId={review?.qualityOptionId ?? null}
              sentimentOptionId={review?.sentimentOptionId ?? null}
              editable={Boolean(myMemberId)}
              commentEditable={clubMember.memberId === myMemberId}
              onSaveQuality={(optionId) => handleSaveQuality(clubMember.memberId, optionId)}
              onSaveSentiment={(optionId) => handleSaveSentiment(clubMember.memberId, optionId)}
              initialComment={review?.comment}
              onSaveComment={handleSaveComment}
            />
          </TableCell>
        )
      })}
      <TableCell>
        {episode.airDate ? (
          <Tooltip title={episode.airDate}>
            <span>{displayYear}</span>
          </Tooltip>
        ) : (
          (displayYear ?? '—')
        )}
      </TableCell>
      <TableCell>
        {episode.director && episode.directorImdbId ? (
          <ImdbLink imdbId={episode.directorImdbId} kind="name" variant="text">
            {episode.director}
          </ImdbLink>
        ) : (
          (episode.director ?? series?.creator ?? '—')
        )}
      </TableCell>
      <TableCell align="right">{episode.runtimeMinutes ? formatDuration(episode.runtimeMinutes) : '—'}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        <TruncatedList items={series?.genre ?? []} maxChars={20} />
      </TableCell>
      <TableCell>
        <CountryFlags codes={series?.originCountry} />
      </TableCell>
      <TableCell>{rating ?? '—'}</TableCell>
      <TableCell align="center">—</TableCell>
    </TableRow>
  )
})

/** A plain icon-only link to a movie pick's optional "where to watch" URL (HBO/Netflix/magnet link/etc., see
 * `MovieSection`) -- episodes have no equivalent field, so `EpisodeRow` always renders the blank "—" fallback
 * directly rather than calling this. */
function WatchLinkCell({ href }: { href: string | null }) {
  if (!href) return <>—</>
  return (
    <Tooltip title={href}>
      <IconButton size="small" component="a" href={href} target="_blank" rel="noopener noreferrer">
        <OpenInNewIcon fontSize="inherit" />
      </IconButton>
    </Tooltip>
  )
}
