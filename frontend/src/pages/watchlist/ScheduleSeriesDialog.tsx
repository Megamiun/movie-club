import RefreshIcon from '@mui/icons-material/Refresh'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { seriesApi } from '../../api/series'
import type { ClubMember, MeetingWithPicks } from '../../api/types'
import { watchlistApi } from '../../api/watchlist'
import { MemberAutocomplete } from '../../components/MemberAutocomplete'
import { useAsync } from '../../hooks/useAsync'
import { useToday } from '../../hooks/useToday'
import { scheduledDates, seasonLabel } from '../../utils/episode'
import { plural } from '../../utils/plural'
import { arrange, inWatchingOrder, moveEpisode, planMeetings, splitEvenly, type PlanEpisode } from './episodePlan'
import { EpisodePlanPreview } from './EpisodePlanPreview'

const MAX_PER_MEETING = 10

/** Spreads a Watchlist series over the club's meetings, with a preview to adjust before anything is saved. */
export function ScheduleSeriesDialog({
  entryId,
  clubId,
  tmdbId,
  title,
  ownerId,
  members,
  meetings,
  onScheduled,
  onClose,
}: {
  entryId: string
  clubId: string
  tmdbId: string
  title: string
  ownerId: string
  members: ClubMember[]
  /** Sorted by date. */
  meetings: MeetingWithPicks[]
  onScheduled: (summary: string) => void
  onClose: () => void
}) {
  const today = useToday().toLocaleDateString('sv')
  const { data: followed, error: followedError } = useAsync(() => seriesApi.list(clubId), [clubId])
  const { data: loaded, error: loadError, setData } = useAsync(() => seriesApi.loadEpisodes(tmdbId), [tmdbId])
  const [pickedSeason, setPickedSeason] = useState<number | null>(null)
  const [perMeeting, setPerMeeting] = useState(1)
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [pickedDates, setPickedDates] = useState<Record<number, string>>({})
  /** Episode ids per meeting once one was dragged. Until then they're split evenly. */
  const [arrangement, setArrangement] = useState<string[][] | null>(null)
  const [chosenById, setChosenById] = useState<string | null>(ownerId)
  const [refreshing, setRefreshing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const error = submitError ?? loadError ?? followedError
  const ready = loaded !== null && followed !== null
  const isNewToClub = ready && !followed.some((series) => series.globalSeriesId === loaded.series.id)

  const dates = scheduledDates(meetings)
  const isScheduled = ({ episode }: PlanEpisode) => dates.has(episode.id)
  const all = loaded ? inWatchingOrder(loaded.seasons) : []
  const seasonNumbers = [...new Set(all.map((item) => item.seasonNumber))]
  const season = pickedSeason ?? all.find((item) => !isScheduled(item))?.seasonNumber ?? seasonNumbers.at(-1)
  const inSeason = all.filter((item) => item.seasonNumber === season)
  const unscheduled = inSeason.filter((item) => !isScheduled(item))
  const removed = unscheduled.filter(({ episode }) => removedIds.includes(episode.id))
  const episodes = unscheduled.filter((item) => !removed.includes(item))
  const scheduledInSeason = inSeason.length - unscheduled.length

  // Continues after what the club already scheduled, so a series isn't watched out of order.
  const lastScheduledBefore = all.slice(0, all.indexOf(unscheduled[0])).reduce((last, { episode }) => {
    const date = dates.get(episode.id) ?? ''
    return date > last ? date : last
  }, '')
  const upcoming = meetings.filter(({ date }) => date >= today && date >= lastScheduledBefore)
  const startDate = (upcoming.find(({ date }) => date > lastScheduledBefore) ?? upcoming.at(0))?.date ?? '9999'
  const groups = arrangement ? arrange(episodes, arrangement) : splitEvenly(episodes, perMeeting)
  const plan = planMeetings(groups, meetings, startDate, pickedDates)
  const used = plan.filter(({ meeting, episodes: group }) => meeting && group.length > 0)
  const fitting = used.flatMap((group) => group.episodes).length

  const startOver = () => {
    setArrangement(null)
    // Later meetings may hold other episodes now, so only the start keeps the date picked for it.
    setPickedDates((prev): Record<number, string> => (prev[0] === undefined ? {} : { 0: prev[0] }))
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    setSubmitError(null)
    try {
      const refreshed = await seriesApi.loadEpisodes(tmdbId, true)
      setData(() => refreshed)
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    } finally {
      setRefreshing(false)
    }
  }

  const handleSchedule = async () => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const { removedFromWatchlist } = await watchlistApi.scheduleSeries(
        entryId,
        used.map((group) => ({
          meetingId: group.meeting!.id,
          episodeIds: group.episodes.map(({ episode }) => episode.id),
        })),
        isNewToClub ? (chosenById ?? undefined) : undefined,
      )
      const summary = `Scheduled ${plural(fitting, 'episode')} in ${plural(used.length, 'meeting')}`
      onScheduled(removedFromWatchlist ? `${summary}. Nothing left, so it's off the watchlist.` : summary)
      onClose()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      slotProps={{ paper: { sx: { mx: 2, width: 'calc(100% - 32px)' } } }}
    >
      <DialogTitle sx={{ overflowWrap: 'anywhere' }}>Schedule {title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}

          {!ready && !error && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={20} />
              <Typography color="text.secondary">Loading episodes…</Typography>
            </Stack>
          )}

          {ready && all.length === 0 && (
            <Typography color="text.secondary">This series has no episodes yet.</Typography>
          )}

          {ready && all.length > 0 && (
            <>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField
                  select
                  size="small"
                  label="Season"
                  value={season}
                  onChange={(event) => {
                    setPickedSeason(Number(event.target.value))
                    setPickedDates({})
                    setArrangement(null)
                  }}
                >
                  {seasonNumbers.map((number) => (
                    <MenuItem key={number} value={number}>
                      {seasonLabel(number)}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label="Episodes per meeting"
                  value={perMeeting}
                  onChange={(event) => {
                    setPerMeeting(Number(event.target.value))
                    startOver()
                  }}
                >
                  {Array.from({ length: MAX_PER_MEETING }, (_, index) => (
                    <MenuItem key={index} value={index + 1}>
                      {index + 1}
                    </MenuItem>
                  ))}
                </TextField>
                {isNewToClub && (
                  <Box sx={{ gridColumn: '1 / -1' }}>
                    <MemberAutocomplete
                      members={members}
                      value={chosenById}
                      onChange={setChosenById}
                      label="Series chosen by"
                      fullWidth
                    />
                  </Box>
                )}
              </Box>

              {scheduledInSeason > 0 && (
                <Typography variant="body2" color="text.secondary">
                  {plural(scheduledInSeason, 'episode')} already scheduled, so left out.
                </Typography>
              )}

              {removed.length > 0 && (
                <Stack direction="row" useFlexGap spacing={0.5} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    Left out (tap to put back):
                  </Typography>
                  {removed.map((item) => (
                    <Chip
                      key={item.episode.id}
                      size="small"
                      label={item.code}
                      title={item.title}
                      onClick={() => setRemovedIds((ids) => ids.filter((id) => id !== item.episode.id))}
                    />
                  ))}
                </Stack>
              )}

              {episodes.length === 0 && <Typography color="text.secondary">Nothing left to schedule here.</Typography>}
              <EpisodePlanPreview
                plan={plan}
                meetings={meetings}
                onMove={(episodeId, index) => setArrangement(moveEpisode(plan, episodeId, index))}
                onPickDate={(index, date) => setPickedDates((prev) => ({ ...prev, [index]: date }))}
                onLeaveOut={(episodeId) => setRemovedIds((ids) => [...ids, episodeId])}
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        {ready && (
          <IconButton
            onClick={handleRefresh}
            disabled={refreshing || submitting}
            title="Look for new seasons and episodes"
            sx={{ mr: 'auto' }}
          >
            {refreshing ? <CircularProgress size={20} /> : <RefreshIcon fontSize="small" />}
          </IconButton>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleSchedule}
          disabled={submitting || fitting === 0 || (isNewToClub && !chosenById)}
        >
          {fitting === 0 ? 'Schedule' : `Schedule ${fitting}`}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
