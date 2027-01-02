import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { useAuth } from '../auth/useAuth'
import DeleteIcon from '@mui/icons-material/Delete'
import EventRepeatIcon from '@mui/icons-material/EventRepeat'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import { meetingsApi } from '../api/meetings'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import { AsyncState } from '../components/AsyncState'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { MovieSection } from './meeting/MovieSection'
import { EpisodeSection } from './meeting/EpisodeSection'
import { MeetingNavigation } from './meeting/MeetingNavigation'
import { RescheduleDialog } from './meeting/RescheduleDialog'
import { patchEpisodeReview } from './meetingsTable/shared'

export function MeetingDetailPage() {
  const { member: viewer } = useAuth()
  const { meetingId } = useParams<{ meetingId: string }>()
  const navigate = useNavigate()
  const {
    data: meeting,
    loading,
    error,
    reload,
    silentReload,
    setData: setMeeting,
  } = useAsync(() => meetingsApi.get(meetingId!), [meetingId])
  const { data: club, silentReload: silentReloadClub } = useAsync(
    () => (meeting ? clubsApi.get(meeting.clubId) : Promise.resolve(null)),
    [meeting?.clubId],
  )
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => (meeting ? clubsApi.getRatingScales(meeting.clubId) : Promise.resolve([])),
    [meeting?.clubId],
  )
  const { data: clubMeetings, silentReload: silentReloadClubMeetings } = useAsync(
    () => (meeting ? meetingsApi.list(meeting.clubId) : Promise.resolve([])),
    [meeting?.clubId],
  )

  useSmartPolling(() => {
    silentReload()
    silentReloadClub()
    silentReloadScales()
    silentReloadClubMeetings()
  }, 7500)

  const hasPicks = meeting !== null && meeting.movies.length + meeting.episodes.length > 0

  const languagePrefs = {
    preferredLanguages: club?.preferredLanguages ?? [],
    ignoredLanguages: club?.ignoredLanguages ?? [],
  }

  const [actionError, setActionError] = useState<string | null>(null)
  const [addChoice, setAddChoice] = useState<'movie' | 'series' | null>(null)
  const [addMenuAnchor, setAddMenuAnchor] = useState<HTMLElement | null>(null)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  // Sorted chronologically (ties broken on id for stability) so prev/next nav steps through the club's full
  // history regardless of which year tab the member arrived from.
  const sortedClubMeetings = [...(clubMeetings ?? [])].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  )
  const currentMeetingIndex = sortedClubMeetings.findIndex((m) => m.id === meetingId)
  // Taken from the club's list while the meeting itself loads, so the header stays put when stepping through meetings.
  const shownMeeting = meeting?.id === meetingId ? meeting : (sortedClubMeetings[currentMeetingIndex] ?? null)
  const previousMeeting = currentMeetingIndex > 0 ? sortedClubMeetings[currentMeetingIndex - 1] : null
  const nextMeeting =
    currentMeetingIndex !== -1 && currentMeetingIndex < sortedClubMeetings.length - 1
      ? sortedClubMeetings[currentMeetingIndex + 1]
      : null

  const handleDelete = async () => {
    if (!meetingId || !meeting) return
    setActionError(null)
    try {
      await meetingsApi.remove(meetingId)
      navigate(`/clubs/${meeting.clubId}`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
      setDeleteConfirmOpen(false)
    }
  }

  return (
    <Box>
      {shownMeeting && (
        <Box sx={{ maxWidth: 520, mb: 3 }}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', minHeight: 40, mb: 1 }}>
            <Button
              component={RouterLink}
              to={`/clubs/${shownMeeting.clubId}?year=${shownMeeting.date.slice(0, 4)}`}
              size="small"
              startIcon={<ArrowBackIcon />}
              sx={{ ml: -0.5 }}
            >
              All meetings
            </Button>
            {viewer && (
              <Box sx={{ display: 'flex', flexShrink: 0 }}>
                <IconButton onClick={(e) => setAddMenuAnchor(e.currentTarget)} title="Add movie or series">
                  <AddIcon />
                </IconButton>
                <Menu anchorEl={addMenuAnchor} open={Boolean(addMenuAnchor)} onClose={() => setAddMenuAnchor(null)}>
                  <MenuItem
                    onClick={() => {
                      setAddChoice('movie')
                      setAddMenuAnchor(null)
                    }}
                  >
                    Movie
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setAddChoice('series')
                      setAddMenuAnchor(null)
                    }}
                  >
                    Series
                  </MenuItem>
                </Menu>
                <IconButton onClick={() => setRescheduleOpen(true)} title="Move, swap, or merge this meeting">
                  <EventRepeatIcon />
                </IconButton>
                <IconButton onClick={() => setDeleteConfirmOpen(true)} title="Delete this meeting">
                  <DeleteIcon />
                </IconButton>
              </Box>
            )}
          </Stack>
          <MeetingNavigation date={shownMeeting.date} previous={previousMeeting} next={nextMeeting} />
        </Box>
      )}
      <AsyncState loading={loading} error={error}>
        {meeting && (
          <>
            {actionError && (
              <Alert severity="error" sx={{ my: 2 }}>
                {actionError}
              </Alert>
            )}

            {rescheduleOpen && clubMeetings && (
              <RescheduleDialog
                meeting={meeting}
                clubMeetings={clubMeetings}
                members={club?.members ?? []}
                onClose={() => setRescheduleOpen(false)}
                onRescheduled={(survivingMeetingId) => {
                  if (survivingMeetingId === meeting.id) reload()
                  else navigate(`/meetings/${survivingMeetingId}`, { replace: true })
                  silentReloadClubMeetings()
                }}
              />
            )}

            <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="xs">
              <DialogTitle>Delete this meeting?</DialogTitle>
              <DialogContent>
                <Typography variant="body2" color="text.secondary">
                  {hasPicks
                    ? 'This meeting still has picks. Move them to another meeting or remove them first.'
                    : 'It has no picks, so nothing else is removed.'}
                </Typography>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
                <Button
                  color="error"
                  variant="contained"
                  startIcon={<DeleteIcon />}
                  onClick={handleDelete}
                  disabled={hasPicks}
                >
                  Delete meeting
                </Button>
              </DialogActions>
            </Dialog>

            {!hasPicks && (
              <Typography color="text.secondary" sx={{ mb: 3 }}>
                Nothing picked yet.
              </Typography>
            )}

            <MovieSection
              meetingId={meeting.id}
              clubId={meeting.clubId}
              scales={scales ?? []}
              members={club?.members ?? []}
              languagePrefs={languagePrefs}
              onPicksChange={silentReload}
              showAddForm={addChoice === 'movie'}
              onCloseAddForm={() => setAddChoice(null)}
            />
            <EpisodeSection
              meetingId={meeting.id}
              clubId={meeting.clubId}
              scales={scales ?? []}
              members={club?.members ?? []}
              languagePrefs={languagePrefs}
              picks={meeting.episodes}
              clubMeetings={clubMeetings ?? []}
              onRate={(...args) =>
                setMeeting((prev) => prev && (patchEpisodeReview([prev], prev.id, ...args)?.[0] ?? prev))
              }
              onPicksChange={() => {
                silentReload()
                silentReloadClubMeetings()
              }}
              showAddForm={addChoice === 'series'}
              onCloseAddForm={() => setAddChoice(null)}
            />
          </>
        )}
      </AsyncState>
    </Box>
  )
}
