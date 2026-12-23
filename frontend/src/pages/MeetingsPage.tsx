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
import type { Theme } from '@mui/material/styles'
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
import { memberName, visibleRatingMembers } from '../utils/members'
import { ratingLabel } from '../utils/rating'
import { needsTranslations, resolveTitle } from '../utils/title'

/** [label] is precomputed at render time so `DragOverlay` doesn't need a second lookup by id. */
interface PickDragData {
  kind: 'movie' | 'episode'
  fromMeetingId: string
  label: string
}

/** Every row in a meeting's block shares the same [meetingId] as its own droppable, reproducing "drop anywhere
 * within this meeting's rows" rather than just its header. */
interface MeetingDropData {
  meetingId: string
}

// Personal display preference (localStorage, not club data). Movies default shown, episodes hidden -- most
// members check movies first and can turn episodes back on.
const MEETING_TYPE_FILTERS_KEY = 'movieclub.meetingTypeFilters'

/** Tabular-digit monospace so day/month/year line up vertically across rows. Uses each OS's UI monospace font
 * (`ui-monospace`) rather than the bare `monospace` keyword, which browsers map to an old typewriter face
 * (Courier New) that clashes with the rest of the app's sans-serif UI. */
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

  // Optimistic: patches the one changed review in local state instead of a save-then-refetch round trip.
  // `MovieRow`/`EpisodeRow` call these before the PUT and again to roll back on failure, passing [onlyIfCurrent]
  // so a rollback no-ops if a second concurrent save already moved the review past what this call wrote.
  // `useCallback`-wrapped so `MovieRow`/`EpisodeRow` can stay `memo`d.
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

  // PointerSensor needs movement before a drag starts, so a plain click on a cell/link/button still passes
  // through. TouchSensor uses a press-and-hold delay instead, since distance alone can't tell a drag from a
  // scroll on touch.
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

  const ratingMembers = visibleRatingMembers(club.members, member !== null)
  const columnCount = 11 + ratingMembers.length
  const meetingsForYear = meetings ?? []
  const seasonNumbers = useSeasonNumbers(meetingsForYear.flatMap((meeting) => meeting.episodes.map((pick) => pick.episode.seasonId)))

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
                <Table size="small" sx={{ '& .MuiTableCell-root': { py: 0.35, px: 1, fontSize: '0.8125rem', borderBottom: 0 } }}>
                  <TableHead>
                    <TableRow sx={{ '& .MuiTableCell-root': { py: 0.5, fontWeight: 600, fontSize: '0.75rem', color: 'text.secondary', bgcolor: 'action.hover' } }}>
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

      {member && (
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
      )}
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
        <Stack spacing={2} sx={{ p: 2, width: 340, maxWidth: 'calc(100vw - 32px)' }}>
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
              sx={{ '& .MuiToggleButton-root': { px: 0.5, fontSize: '0.75rem', whiteSpace: 'nowrap' } }}
            >
              <ToggleButton value="emoji">Emoji</ToggleButton>
              <ToggleButton value="description">Description</ToggleButton>
              <ToggleButton value="none">No text</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Stack>
      </Popover>
    </>
  )
}


/** Meeting-boundary line: a dark line on light mode, a light one on dark mode. */
const meetingSeparator = (theme: Theme) =>
  `1px solid ${theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.2)'}`

/** Whole-row tint for the current calendar week, rather than a separate icon badge. `action.focus` is MUI's
 * token for this kind of subtle emphasis, distinct from `action.selected`/`action.hover` (which still win when
 * both apply). Purely a client-side date comparison -- there's no server-side "current meeting" concept. */
function currentWeekBg(isThisWeek: boolean, isHovered: boolean) {
  if (isHovered) return 'action.selected'
  return isThisWeek ? 'action.focus' : undefined
}

/** A meeting's header row is always its own drop target, rather than relying on a pick row being present --
 * needed for an empty meeting with no pick rows of its own. */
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
      sx={{
        '& td': {
          bgcolor: currentWeekBg(isCurrentWeek(meeting.date), isHovered) ?? 'action.hover',
          fontWeight: 600,
          borderTop: meetingSeparator,
        },
      }}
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

function SeriesTitle({ series, club }: { series: Series; club: ClubOutletContext['club'] }) {
  const translations = useTranslations('series', series.globalSeriesId, series.translations, needsTranslations(series, club))
  return <>{resolveTitle({ ...series, translations }, club)}</>
}

// `memo`d so a rating change in one meeting doesn't re-render every other meeting's rows -- relies on
// `MeetingsPage` handing stable callback references via `useCallback`.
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

  // The date rides on the block's first visible line (first movie, first episode group's series label, or a
  // bare episode row) instead of a separate header row. An empty/fully-filtered meeting still needs
  // `MeetingDropRow`, since there's no pick row left to carry the date or act as a drop target.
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
            sx={{ borderTop: meetingSeparator, bgcolor: currentWeekBg(thisWeek, isHovered) }}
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

/** The rollback guard: true when [onlyIfCurrent] is absent, or [memberId]'s review in [reviews] still matches
 * exactly the field(s) named in it. Only checks fields actually present as a key, so a quality-only rollback
 * doesn't spuriously refuse after an unrelated sentiment save. */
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

/** Replaces [memberId]'s review in [reviews] (preserving other fields) or appends one via [createIfMissing].
 * `quality`/`sentiment` are `undefined` when untouched by this call vs. `null` when explicitly cleared. */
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

// `memo`d together with `patchMovieReview`/`patchEpisodeReview`'s `useCallback` wrap above -- a rating click
// only replaces the one changed pick's reference, so other rows' props stay stable and `memo` skips them.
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
  const { member: viewer } = useAuth()
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({ id: movie.id, data: dragData, disabled: !viewer })
  const { setNodeRef: setDroppableRef } = useDroppable({ id: `drop-${meetingId}-movie-${movie.id}`, data: { meetingId } satisfies MeetingDropData })
  const rowRef = useForkRef(setDraggableRef, setDroppableRef, registerRow)
  // Computed once and shared by both handlers below instead of each re-scanning `pick.reviews`.
  const myReview = pick.reviews.find((r) => r.memberId === myMemberId)

  // Optimistic. [targetMemberId] is whichever column was clicked -- any club member may correct any other
  // member's pick (see InlineRatingEditor's doc comment), so this isn't always `myMemberId`.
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

  // Not optimistic -- comment isn't rendered in this compact box, so the next poll picks it up instead. No
  // dedicated endpoint (same gap as MovieSection.tsx), so this goes through the combined PUT, passing quality/
  // sentiment back unchanged to avoid clobbering them.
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
          '& td': { borderTop: meetingSeparator },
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
        {error && (
          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
            {error}
          </Typography>
        )}
      </TableCell>
      {visibleRatingMembers(club.members, viewer !== null).map((clubMember) => {
        const review = pick.reviews.find((r) => r.memberId === clubMember.memberId)
        return (
          <TableCell key={clubMember.memberId} align="center">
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
      <TableCell>
        <ImdbRatingLink rating={ratingLabel(movie)} imdbId={movie.imdbId} />
      </TableCell>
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
  const { member: viewer } = useAuth()
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({ id: episode.id, data: dragData, disabled: !viewer })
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
          '& td': { borderTop: meetingSeparator },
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
        {error && (
          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
            {error}
          </Typography>
        )}
      </TableCell>
      {visibleRatingMembers(club.members, viewer !== null).map((clubMember) => {
        const review = pick.reviews.find((r) => r.memberId === clubMember.memberId)
        return (
          <TableCell key={clubMember.memberId} align="center">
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
      <TableCell>
        <ImdbRatingLink rating={rating} imdbId={episode.imdbId} />
      </TableCell>
      <TableCell align="center">—</TableCell>
    </TableRow>
  )
})

/** Movie picks' optional "where to watch" link -- episodes have no equivalent field. */
function ImdbRatingLink({ rating, imdbId }: { rating: string | null; imdbId: string | null }) {
  if (!rating) return <>—</>
  if (!imdbId) return <>{rating}</>
  return (
    <Tooltip title="Open on IMDb">
      <Link
        href={`https://www.imdb.com/title/${imdbId}/`}
        target="_blank"
        rel="noreferrer"
        underline="hover"
        color="inherit"
        onClick={(e) => e.stopPropagation()}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {rating} <OpenInNewIcon sx={{ fontSize: '0.875em', verticalAlign: 'middle' }} />
      </Link>
    </Tooltip>
  )
}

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
