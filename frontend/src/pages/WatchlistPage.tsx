import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import EventIcon from '@mui/icons-material/Event'
import LiveTvIcon from '@mui/icons-material/LiveTv'
import MovieIcon from '@mui/icons-material/Movie'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useOutletContext } from 'react-router-dom'
import { meetingsApi } from '../api/meetings'
import { moviesApi } from '../api/movies'
import { seriesApi } from '../api/series'
import { watchlistApi } from '../api/watchlist'
import { ApiError } from '../api/client'
import type { ClubMember, MeetingWithPicks, TmdbSearchResult, WatchlistEntry } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { CountryFlags } from '../components/CountryFlags'
import { MemberAutocomplete } from '../components/MemberAutocomplete'
import { MemberBadge } from '../components/MemberBadge'
import { MoveToMeetingDialog } from '../components/MoveToMeetingDialog'
import { TmdbSearchAutocomplete } from '../components/TmdbSearchAutocomplete'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { resolveTitle, type LanguagePreferences } from '../utils/title'
import { ScheduleSeriesDialog } from './watchlist/ScheduleSeriesDialog'

/** One mixed, member-ordered list (movies and series together) per member, full-width, viewer's own section
 * first -- so on a phone you see your own whole list before anyone else's. */
export function WatchlistPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const { data: entries, loading, error, silentReload, setData } = useAsync(() => watchlistApi.list(club.id), [club.id])
  const { data: meetings, silentReload: reloadMeetings } = useAsync(() => meetingsApi.list(club.id), [club.id])
  const [addOpen, setAddOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useSmartPolling(silentReload, 7500)
  const sortedMeetings = [...(meetings ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const languagePrefs: LanguagePreferences = {
    preferredLanguages: club.preferredLanguages,
    ignoredLanguages: club.ignoredLanguages,
  }

  const orderedMembers = [...club.members].sort((a, b) => {
    if (a.memberId === member?.id) return -1
    if (b.memberId === member?.id) return 1
    return a.rotationOrder - b.rotationOrder
  })

  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
      >
        <Typography variant="h5">Watchlist</Typography>
        {member && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAddOpen(true)}>
            Add movie or series
          </Button>
        )}
      </Stack>

      {member && addOpen && (
        <AddToWatchlistDialog
          clubId={club.id}
          members={orderedMembers}
          defaultMemberId={member.id}
          onClose={() => setAddOpen(false)}
          onAdded={() => {
            setAddOpen(false)
            setNotice('Added to watchlist')
            silentReload()
          }}
        />
      )}
      <Snackbar open={notice !== null} autoHideDuration={3000} onClose={() => setNotice(null)} message={notice ?? ''} />

      <AsyncState loading={loading} error={error}>
        <Stack spacing={0} sx={{ mt: 3 }}>
          {orderedMembers.map((sectionMember) => (
            <WatchlistMemberSection
              key={sectionMember.memberId}
              member={sectionMember}
              entries={(entries ?? [])
                .filter((entry) => entry.memberId === sectionMember.memberId)
                .sort((a, b) => a.position - b.position)}
              isOwnSection={sectionMember.memberId === member?.id}
              members={club.members}
              meetings={sortedMeetings}
              languagePrefs={languagePrefs}
              onChange={silentReload}
              onScheduled={(summary) => {
                setNotice(summary)
                reloadMeetings()
              }}
              onReorder={(reordered) =>
                setData((prev) =>
                  prev == null
                    ? prev
                    : [...prev.filter((entry) => entry.memberId !== sectionMember.memberId), ...reordered],
                )
              }
            />
          ))}
        </Stack>
      </AsyncState>
    </Box>
  )
}

const CARD_WIDTH = 150

type WatchlistTypeFilter = 'ALL' | 'MOVIE' | 'SERIES'

const TYPE_FILTER_LABELS: Record<WatchlistTypeFilter, string> = { ALL: 'All', MOVIE: 'Movies', SERIES: 'Series' }

/** An icon on phones, where the words would leave no room for the member's name. */
function TypeFilterLabel({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <>
      <Box component="span" sx={{ display: { xs: 'inline-flex', sm: 'none' }, mr: 0.5 }}>
        {icon}
      </Box>
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, mr: 0.5 }}>
        {text}
      </Box>
    </>
  )
}

function WatchlistMemberSection({
  member,
  entries,
  isOwnSection,
  members,
  meetings,
  languagePrefs,
  onChange,
  onScheduled,
  onReorder,
}: {
  member: ClubMember
  entries: WatchlistEntry[]
  isOwnSection: boolean
  members: ClubMember[]
  meetings: MeetingWithPicks[]
  languagePrefs: LanguagePreferences
  onChange: () => void
  onScheduled: (summary: string) => void
  onReorder: (reordered: WatchlistEntry[]) => void
}) {
  const [dragError, setDragError] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<WatchlistTypeFilter>('ALL')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const movieCount = entries.filter((entry) => entry.type === 'MOVIE').length
  const seriesCount = entries.filter((entry) => entry.type === 'SERIES').length
  const visibleEntries = typeFilter === 'ALL' ? entries : entries.filter((entry) => entry.type === typeFilter)

  /** `WatchlistService.moveEntry` shifts every sibling in between server-side, so one call moves the entry
   * straight to its dropped index. Each section has its own `DndContext`, so a card can't be dropped into
   * another member's section. `onReorder` applies the new order optimistically before the PATCH resolves --
   * otherwise dnd-kit's drag transform resets visually and the card flashes back before snapping to the real
   * position; rolled back on failure. */
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = entries.findIndex((entry) => entry.id === active.id)
    const newIndex = entries.findIndex((entry) => entry.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return

    const previousOrder = entries
    onReorder(arrayMove(entries, oldIndex, newIndex).map((entry, index) => ({ ...entry, position: index })))

    setDragError(null)
    try {
      await watchlistApi.move(active.id as string, newIndex)
      onChange()
    } catch (err) {
      onReorder(previousOrder)
      setDragError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          alignItems: 'center',
          height: 56,
          position: 'sticky',
          top: 48,
          zIndex: 1,
          bgcolor: 'background.default',
        }}
      >
        <MemberBadge member={member} size={28} />
        <Typography variant="h6" noWrap title={member.name} sx={{ minWidth: 0 }}>
          {member.name}
        </Typography>
        {entries.length > 0 && (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={typeFilter}
            onChange={(_, value: WatchlistTypeFilter | null) => value && setTypeFilter(value)}
            sx={{ ml: 'auto', flexShrink: 0, whiteSpace: 'nowrap' }}
          >
            <ToggleButton value="ALL">{`${TYPE_FILTER_LABELS.ALL} (${entries.length})`}</ToggleButton>
            <ToggleButton value="MOVIE" aria-label={`${TYPE_FILTER_LABELS.MOVIE} (${movieCount})`}>
              <TypeFilterLabel icon={<MovieIcon fontSize="small" />} text={TYPE_FILTER_LABELS.MOVIE} />
              {`(${movieCount})`}
            </ToggleButton>
            <ToggleButton value="SERIES" aria-label={`${TYPE_FILTER_LABELS.SERIES} (${seriesCount})`}>
              <TypeFilterLabel icon={<LiveTvIcon fontSize="small" />} text={TYPE_FILTER_LABELS.SERIES} />
              {`(${seriesCount})`}
            </ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>

      {entries.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          Nothing here yet.
        </Typography>
      )}

      {entries.length > 0 && visibleEntries.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No {TYPE_FILTER_LABELS[typeFilter].toLowerCase()} in this watchlist.
        </Typography>
      )}

      {dragError && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setDragError(null)}>
          {dragError}
        </Alert>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        {/* rectSortingStrategy, not verticalListSortingStrategy -- cards wrap into a grid, not a single column. */}
        <SortableContext items={visibleEntries.map((entry) => entry.id)} strategy={rectSortingStrategy}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_WIDTH}px, 1fr))`,
              columnGap: 3,
              rowGap: 3,
            }}
          >
            {visibleEntries.map((entry) => (
              <WatchlistCard
                key={entry.id}
                entry={entry}
                members={members}
                meetings={meetings}
                isOwner={isOwnSection}
                languagePrefs={languagePrefs}
                onChange={onChange}
                onScheduled={onScheduled}
                showType={typeFilter === 'ALL'}
              />
            ))}
          </Box>
        </SortableContext>
      </DndContext>
      <Box sx={{ height: 96 }} />
    </Box>
  )
}

/** Any member may add to any other member's watchlist (not owner-restricted), so the target-member picker
 * defaults to the viewer's own list. */
function AddToWatchlistDialog({
  clubId,
  members,
  defaultMemberId,
  onClose,
  onAdded,
}: {
  clubId: string
  members: ClubMember[]
  defaultMemberId: string | null
  onClose: () => void
  onAdded: () => void
}) {
  const [type, setType] = useState<'MOVIE' | 'SERIES'>('MOVIE')
  const [selectedResult, setSelectedResult] = useState<TmdbSearchResult | null>(null)
  const [targetMemberId, setTargetMemberId] = useState(defaultMemberId)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedResult || !targetMemberId) return
    setSubmitError(null)
    try {
      await watchlistApi.add(clubId, type, selectedResult.tmdbId, targetMemberId)
      onAdded()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={handleAdd} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <DialogTitle>Add to watchlist</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {submitError && <Alert severity="error">{submitError}</Alert>}
            <ToggleButtonGroup
              size="small"
              exclusive
              value={type}
              onChange={(_, value) => {
                if (value) {
                  setType(value)
                  setSelectedResult(null)
                }
              }}
            >
              <ToggleButton value="MOVIE">Movie</ToggleButton>
              <ToggleButton value="SERIES">Series</ToggleButton>
            </ToggleButtonGroup>
            <TmdbSearchAutocomplete
              search={type === 'MOVIE' ? moviesApi.search : seriesApi.search}
              value={selectedResult}
              onChange={setSelectedResult}
              label={`Search ${type === 'MOVIE' ? 'movies' : 'series'} by title, TMDb ID or IMDb link`}
            />
            <MemberAutocomplete
              members={members}
              value={targetMemberId}
              onChange={setTargetMemberId}
              label="Add to"
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant="contained"
            startIcon={<AddIcon />}
            disabled={!selectedResult || !targetMemberId}
          >
            Add
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

function WatchlistCard({
  entry,
  members,
  meetings,
  isOwner,
  languagePrefs,
  onChange,
  onScheduled,
  showType = false,
}: {
  entry: WatchlistEntry
  members: ClubMember[]
  meetings: MeetingWithPicks[]
  isOwner: boolean
  languagePrefs: LanguagePreferences
  onChange: () => void
  onScheduled: (summary: string) => void
  showType?: boolean
}) {
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { member } = useAuth()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id })

  const handleDelete = async () => {
    setConfirmOpen(false)
    setError(null)
    try {
      await watchlistApi.remove(entry.id)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Not owner-restricted, unlike editing/deleting -- any member may schedule from someone else's
  // Watchlist onto a meeting, same as adding one from scratch.
  const canSchedule = meetings.length > 0 && (entry.type === 'MOVIE' || entry.tmdbId !== null)
  // No customTitle/displayTitlePreference/displayLanguageCode on a watchlist entry -- title always resolves as ORIGINAL.
  const title = resolveTitle(
    {
      originalTitle: entry.title,
      originalLanguage: entry.originalLanguage,
      translations: entry.translations,
      customTitle: null,
      displayTitlePreference: 'ORIGINAL',
      displayLanguageCode: null,
    },
    languagePrefs,
  )

  return (
    <Box
      ref={setNodeRef}
      sx={{
        opacity: isDragging ? 0.5 : 1,
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mb: 0.25 }}>
        <Box
          {...(member ? attributes : {})}
          {...(member ? listeners : {})}
          sx={{ display: 'flex', alignItems: 'center', cursor: 'grab', color: 'text.disabled', touchAction: 'none' }}
          title="Drag to reorder"
        >
          <DragIndicatorIcon fontSize="small" />
        </Box>
        {isOwner && (
          <IconButton size="small" onClick={() => setConfirmOpen(true)} title="Remove" sx={{ p: 0.25 }}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        )}
        <Box sx={{ flexGrow: 1 }} />
        {entry.originCountry && entry.originCountry.length > 0 && (
          <Box sx={{ fontSize: '0.875rem', lineHeight: 1.2 }}>
            <CountryFlags codes={entry.originCountry} />
          </Box>
        )}
        {showType && (
          <Tooltip title={entry.type === 'SERIES' ? 'Series' : 'Movie'}>
            <Box component="span" sx={{ display: 'inline-flex', color: 'text.secondary' }}>
              {entry.type === 'SERIES' ? <LiveTvIcon fontSize="small" /> : <MovieIcon fontSize="small" />}
            </Box>
          </Tooltip>
        )}
      </Stack>

      <Box sx={{ position: 'relative' }} title={title}>
        {entry.posterUrl ? (
          <>
            <Box
              component="img"
              src={entry.posterUrl}
              alt=""
              sx={{ display: 'block', width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1 }}
            />
            {/* Transparent rather than hidden, so the browser's find still matches it and highlights it on the poster. */}
            <Typography
              sx={{
                position: 'absolute',
                inset: 'auto 8px 8px',
                color: 'transparent',
                fontWeight: 500,
                lineHeight: 1.2,
                overflowWrap: 'anywhere',
              }}
            >
              {title}
            </Typography>
          </>
        ) : (
          <Stack
            spacing={1}
            sx={{
              width: '100%',
              aspectRatio: '2 / 3',
              borderRadius: 1,
              p: 1,
              bgcolor: 'action.hover',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              color: 'text.secondary',
            }}
          >
            {entry.type === 'SERIES' ? <LiveTvIcon /> : <MovieIcon />}
            <Typography variant="body2" sx={{ fontWeight: 500, maxWidth: '100%', overflowWrap: 'anywhere' }}>
              {title}
            </Typography>
          </Stack>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 0.5 }}>
          {error}
        </Alert>
      )}

      {confirmOpen && (
        <Dialog open onClose={() => setConfirmOpen(false)} fullWidth maxWidth="xs">
          <DialogTitle>Remove from watchlist?</DialogTitle>
          <DialogContent>
            <Typography>{title} will be removed from this watchlist.</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button color="error" variant="contained" onClick={handleDelete}>
              Remove
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {member && canSchedule && (
        <>
          <Button
            size="small"
            variant="outlined"
            fullWidth
            startIcon={<EventIcon fontSize="small" />}
            onClick={() => setScheduleOpen(true)}
            sx={{ mt: 0.5 }}
          >
            Schedule
          </Button>
          {scheduleOpen && entry.type === 'MOVIE' && (
            <MoveToMeetingDialog
              entryId={entry.id}
              meetings={meetings}
              onClose={() => setScheduleOpen(false)}
              onMoved={() => {
                onChange()
                onScheduled('Moved to meeting')
              }}
            />
          )}
          {scheduleOpen && entry.type === 'SERIES' && entry.tmdbId && (
            <ScheduleSeriesDialog
              entryId={entry.id}
              clubId={entry.clubId}
              tmdbId={entry.tmdbId}
              title={title}
              ownerId={entry.memberId}
              members={members}
              meetings={meetings}
              onScheduled={(summary) => {
                onChange()
                onScheduled(summary)
              }}
              onClose={() => setScheduleOpen(false)}
            />
          )}
        </>
      )}
    </Box>
  )
}
