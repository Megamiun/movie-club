import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import EventIcon from '@mui/icons-material/Event'
import LiveTvIcon from '@mui/icons-material/LiveTv'
import MovieIcon from '@mui/icons-material/Movie'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { meetingsApi } from '../api/meetings'
import { moviesApi } from '../api/movies'
import { seriesApi } from '../api/series'
import { watchlistApi } from '../api/watchlist'
import { ApiError } from '../api/client'
import type { ClubMember, Meeting, TmdbSearchResult, WatchlistEntry } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { CountryFlags } from '../components/CountryFlags'
import { ImdbLink } from '../components/ImdbLink'
import { MemberAutocomplete } from '../components/MemberAutocomplete'
import { MemberBadge } from '../components/MemberBadge'
import { TmdbSearchAutocomplete } from '../components/TmdbSearchAutocomplete'
import { useAuth } from '../auth/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { useDateDisplay } from '../settings/DateDisplayContext'
import { formatMeetingDate } from '../utils/date'
import { orderMeetingsByProximity } from '../utils/meetings'
import { ratingLabel } from '../utils/rating'
import { resolveTitle, type LanguagePreferences } from '../utils/title'

/** One mixed, member-ordered list (movies and series together) per member, full-width, viewer's own section
 * first -- so on a phone you see your own whole list before anyone else's. */
export function WatchlistPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const { data: entries, loading, error, silentReload, setData } = useAsync(() => watchlistApi.list(club.id), [club.id])
  const { data: meetings } = useAsync(() => meetingsApi.list(club.id), [club.id])

  useSmartPolling(silentReload, 7500)
  const sortedMeetings = [...(meetings ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const languagePrefs: LanguagePreferences = { preferredLanguages: club.preferredLanguages, ignoredLanguages: club.ignoredLanguages }

  const orderedMembers = [...club.members].sort((a, b) => {
    if (a.memberId === member?.id) return -1
    if (b.memberId === member?.id) return 1
    return a.rotationOrder - b.rotationOrder
  })

  return (
    <Box>
      <Typography variant="h5" gutterBottom>
        Watchlist
      </Typography>

      {member && (
        <AddToWatchlistForm clubId={club.id} members={orderedMembers} defaultMemberId={member.id} onChange={silentReload} />
      )}

      <AsyncState loading={loading} error={error}>
        <Stack spacing={4} sx={{ mt: 3 }}>
          {orderedMembers.map((sectionMember) => (
            <WatchlistMemberSection
              key={sectionMember.memberId}
              member={sectionMember}
              entries={(entries ?? [])
                .filter((entry) => entry.memberId === sectionMember.memberId)
                .sort((a, b) => a.position - b.position)}
              isOwnSection={sectionMember.memberId === member?.id}
              meetings={sortedMeetings}
              languagePrefs={languagePrefs}
              onChange={silentReload}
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

function WatchlistMemberSection({
  member,
  entries,
  isOwnSection,
  meetings,
  languagePrefs,
  onChange,
  onReorder,
}: {
  member: ClubMember
  entries: WatchlistEntry[]
  isOwnSection: boolean
  meetings: Meeting[]
  languagePrefs: LanguagePreferences
  onChange: () => void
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
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
        <MemberBadge member={member} size={28} />
        <Typography variant="h6">{member.name}</Typography>
        {entries.length > 0 && (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={typeFilter}
            onChange={(_, value: WatchlistTypeFilter | null) => value && setTypeFilter(value)}
            sx={{ ml: 'auto' }}
          >
            <ToggleButton value="ALL">{`${TYPE_FILTER_LABELS.ALL} (${entries.length})`}</ToggleButton>
            <ToggleButton value="MOVIE">{`${TYPE_FILTER_LABELS.MOVIE} (${movieCount})`}</ToggleButton>
            <ToggleButton value="SERIES">{`${TYPE_FILTER_LABELS.SERIES} (${seriesCount})`}</ToggleButton>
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
          <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_WIDTH}px, 1fr))`, gap: 1.5 }}>
            {visibleEntries.map((entry) => (
              <WatchlistCard
                key={entry.id}
                entry={entry}
                meetings={meetings}
                isOwner={isOwnSection}
                languagePrefs={languagePrefs}
                onChange={onChange}
                showType={typeFilter === 'ALL'}
              />
            ))}
          </Box>
        </SortableContext>
      </DndContext>
    </Box>
  )
}

/** One form at the top of the page, not repeated per-member section -- any member may add to any other member's
 * watchlist (not owner-restricted), so this has an explicit target-member picker defaulting to the viewer's own list. */
function AddToWatchlistForm({
  clubId,
  members,
  defaultMemberId,
  onChange,
}: {
  clubId: string
  members: ClubMember[]
  defaultMemberId: string | null
  onChange: () => void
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
      setSelectedResult(null)
      onChange()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box component="form" onSubmit={handleAdd} sx={{ mb: 1 }}>
      {submitError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {submitError}
        </Alert>
      )}
      <Stack spacing={1}>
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
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
          <TmdbSearchAutocomplete
            search={type === 'MOVIE' ? moviesApi.search : seriesApi.search}
            value={selectedResult}
            onChange={setSelectedResult}
            label={`Search ${type === 'MOVIE' ? 'movies' : 'series'}`}
          />
          <MemberAutocomplete members={members} value={targetMemberId} onChange={setTargetMemberId} label="Add to" />
          <Button type="submit" variant="contained" startIcon={<AddIcon />} disabled={!selectedResult || !targetMemberId}>
            Add
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}

function WatchlistCard({
  entry,
  meetings,
  isOwner,
  languagePrefs,
  onChange,
  showType = false,
}: {
  entry: WatchlistEntry
  meetings: Meeting[]
  isOwner: boolean
  languagePrefs: LanguagePreferences
  onChange: () => void
  showType?: boolean
}) {
  const [targetMeetingId, setTargetMeetingId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { member } = useAuth()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id })
  const { dateStyle } = useDateDisplay()

  const handleDelete = async () => {
    setError(null)
    try {
      await watchlistApi.remove(entry.id)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleMoveToMeeting = async () => {
    if (!targetMeetingId) return
    setError(null)
    try {
      await watchlistApi.moveToMeeting(entry.id, targetMeetingId)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const rating = ratingLabel(entry)
  // Not owner-restricted, unlike editing/deleting -- any member may schedule a movie from someone else's
  // Watchlist onto a meeting, same as adding one from scratch.
  const canMoveToMeeting = entry.type === 'MOVIE' && meetings.length > 0
  const orderedMeetings = orderMeetingsByProximity(meetings, new Date().toISOString().slice(0, 10))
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
          <IconButton size="small" onClick={handleDelete} title="Remove" sx={{ ml: 'auto', p: 0.25 }}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        )}
      </Stack>

      {entry.posterUrl ? (
        <Box component="img" src={entry.posterUrl} alt="" sx={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1 }} />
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
          {entry.type === 'SERIES' ? <LiveTvIcon /> : <MovieIcon />}
        </Box>
      )}

      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between', mt: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 500, lineHeight: 1.2, minWidth: 0, overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        {entry.originCountry && entry.originCountry.length > 0 && (
          <Box sx={{ flexShrink: 0, fontSize: '0.875rem', lineHeight: 1.2 }}>
            <CountryFlags codes={entry.originCountry} />
          </Box>
        )}
      </Stack>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexWrap: 'wrap', mt: 0.25 }}>
        {showType && (
          <Tooltip title={entry.type === 'SERIES' ? 'Series' : 'Movie'}>
            <Box component="span" sx={{ display: 'inline-flex', color: 'text.secondary', alignSelf: 'center' }}>
              {entry.type === 'SERIES' ? <LiveTvIcon fontSize="small" /> : <MovieIcon fontSize="small" />}
            </Box>
          </Tooltip>
        )}
        {entry.year && <Chip size="small" label={entry.year} />}
        {rating && <Chip size="small" label={rating} />}
        <ImdbLink imdbId={entry.imdbId} />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mt: 0.5 }}>
          {error}
        </Alert>
      )}

      {member && canMoveToMeeting && (
        <Stack spacing={0.5} sx={{ mt: 0.5 }}>
          <Autocomplete
            size="small"
            disableClearable
            options={orderedMeetings}
            getOptionLabel={(m) => formatMeetingDate(m.date, dateStyle)}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            value={orderedMeetings.find((m) => m.id === targetMeetingId)}
            onChange={(_, option) => setTargetMeetingId(option?.id ?? '')}
            renderInput={(params) => <TextField {...params} label="Move to meeting" />}
            sx={{ '& .MuiInputBase-input': { cursor: 'pointer' } }}
          />
          <Button
            size="small"
            variant="outlined"
            startIcon={<EventIcon fontSize="small" />}
            onClick={handleMoveToMeeting}
            disabled={!targetMeetingId}
          >
            Move
          </Button>
        </Stack>
      )}
    </Box>
  )
}
