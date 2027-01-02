import RefreshIcon from '@mui/icons-material/Refresh'
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { episodesApi, seriesApi } from '../../api/series'
import type { ClubMember, Episode, MeetingWithPicks, SeasonEpisodes, TmdbSearchResult } from '../../api/types'
import { watchlistApi } from '../../api/watchlist'
import { useAuth } from '../../auth/useAuth'
import { MemberAutocomplete } from '../../components/MemberAutocomplete'
import { TmdbSearchAutocomplete } from '../../components/TmdbSearchAutocomplete'
import { useAsync } from '../../hooks/useAsync'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'
import type { LanguagePreferences } from '../../utils/title'
import { clubSeriesOptions, scheduledDates } from './seriesOptions'

const seasonLabel = (number: number) => (number === 0 ? 'Specials' : `Season ${number}`)

/** The first season with something left to schedule. Specials only count when there's nothing else. */
function defaultSeason(seasons: SeasonEpisodes[], isScheduled: (episode: Episode) => boolean) {
  const regular = seasons.filter(({ season, episodes }) => season.number > 0 && episodes.length > 0)
  return regular.find(({ episodes }) => !episodes.every(isScheduled)) ?? regular.at(-1) ?? seasons.at(0)
}

export function AddEpisodesDialog({
  meetingId,
  clubId,
  members,
  languagePrefs,
  clubMeetings,
  onAdded,
  onClose,
}: {
  meetingId: string
  clubId: string
  members: ClubMember[]
  languagePrefs: LanguagePreferences
  clubMeetings: MeetingWithPicks[]
  onAdded: () => void
  onClose: () => void
}) {
  const { member: viewer } = useAuth()
  const { dateStyle } = useDateDisplay()
  const { data: followed } = useAsync(() => seriesApi.list(clubId), [clubId])
  const { data: underwayIds } = useAsync(() => seriesApi.listUnderway(clubId), [clubId])
  const { data: watchlist } = useAsync(() => watchlistApi.list(clubId), [clubId])
  const [selected, setSelected] = useState<TmdbSearchResult | null>(null)
  const {
    data: loaded,
    loading,
    error,
    setData: setLoaded,
  } = useAsync(() => (selected ? seriesApi.loadEpisodes(selected.tmdbId) : Promise.resolve(null)), [selected?.tmdbId])
  const [pickedSeasonId, setPickedSeasonId] = useState<string | null>(null)
  const [tickedIds, setTickedIds] = useState<string[]>([])
  const [chosenById, setChosenById] = useState<string | null>(viewer?.id ?? null)
  const [refreshing, setRefreshing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Waits for all three, so the list doesn't reorder itself while it's open.
  const suggestions =
    followed && underwayIds && watchlist
      ? clubSeriesOptions(followed, underwayIds, watchlist, viewer?.id, languagePrefs)
      : []
  const dates = scheduledDates(clubMeetings)
  const idsInMeeting = new Set(
    clubMeetings.find((meeting) => meeting.id === meetingId)?.episodes.map((pick) => pick.episode.id),
  )

  const shown = selected && !loading ? loaded : null
  const current =
    shown?.seasons.find(({ season }) => season.id === pickedSeasonId) ??
    (shown && defaultSeason(shown.seasons, (episode) => dates.has(episode.id)))
  const unscheduledIds =
    current?.episodes.filter((episode) => !dates.has(episode.id)).map((episode) => episode.id) ?? []
  const allTicked = unscheduledIds.length > 0 && unscheduledIds.every((id) => tickedIds.includes(id))
  const isNewToClub = shown !== null && followed !== null && !followed.some((s) => s.globalSeriesId === shown.series.id)

  const handleSelect = (series: TmdbSearchResult | null) => {
    setSelected(series)
    setPickedSeasonId(null)
    setTickedIds([])
    setSubmitError(null)
  }

  const toggle = (episodeId: string) =>
    setTickedIds((ids) => (ids.includes(episodeId) ? ids.filter((id) => id !== episodeId) : [...ids, episodeId]))

  const toggleAll = () =>
    setTickedIds((ids) => [...ids.filter((id) => !unscheduledIds.includes(id)), ...(allTicked ? [] : unscheduledIds)])

  const handleRefresh = async () => {
    if (!selected) return
    const { tmdbId } = selected
    setRefreshing(true)
    setSubmitError(null)
    try {
      const refreshed = await seriesApi.loadEpisodes(tmdbId, true)
      setLoaded((prev) => (prev?.series.id === refreshed.series.id ? refreshed : prev))
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    } finally {
      setRefreshing(false)
    }
  }

  const handleAdd = async () => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      await episodesApi.addToMeeting(meetingId, tickedIds, isNewToClub ? (chosenById ?? undefined) : undefined)
      onAdded()
      onClose()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
      setSubmitting(false)
    }
  }

  const noteFor = (episode: Episode): string | null => {
    if (idsInMeeting.has(episode.id)) return 'Already in this meeting'
    const scheduled = dates.get(episode.id)
    if (scheduled) return `In the ${formatMeetingDate(scheduled, dateStyle)} meeting`
    if (episode.airDate && episode.airDate > new Date().toLocaleDateString('sv'))
      return `Airs ${formatMeetingDate(episode.airDate, dateStyle)}`
    return null
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Add episodes</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {(submitError ?? (selected && error)) && <Alert severity="error">{submitError ?? error}</Alert>}
        <Stack sx={{ pt: 1 }}>
          <TmdbSearchAutocomplete
            search={seriesApi.search}
            suggestions={suggestions}
            value={selected}
            onChange={handleSelect}
            label="Search series by title, TMDb ID or IMDb link"
          />
        </Stack>

        {selected && loading && (
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={20} />
            <Typography color="text.secondary">Loading episodes…</Typography>
          </Stack>
        )}

        {shown && !current && <Typography color="text.secondary">This series has no episodes yet.</Typography>}

        {shown && current && (
          <>
            {isNewToClub && (
              <MemberAutocomplete
                members={members}
                value={chosenById}
                onChange={setChosenById}
                label="Series chosen by"
                fullWidth
              />
            )}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <TextField
                select
                size="small"
                label="Season"
                value={current.season.id}
                onChange={(event) => setPickedSeasonId(event.target.value)}
                sx={{ flexGrow: 1, minWidth: 0 }}
              >
                {shown.seasons.map(({ season }) => (
                  <MenuItem key={season.id} value={season.id}>
                    {seasonLabel(season.number)}
                  </MenuItem>
                ))}
              </TextField>
              <Button size="small" onClick={toggleAll} disabled={unscheduledIds.length === 0} sx={{ flexShrink: 0 }}>
                {allTicked ? 'Clear' : 'Select all'}
              </Button>
            </Stack>
            <List dense disablePadding sx={{ overflowY: 'auto', minHeight: 120, maxHeight: 360, mx: -1 }}>
              {current.episodes.map((episode) => (
                <ListItemButton
                  key={episode.id}
                  onClick={() => toggle(episode.id)}
                  disabled={idsInMeeting.has(episode.id)}
                  sx={{ px: 1, borderRadius: 1 }}
                >
                  <Checkbox
                    size="small"
                    checked={idsInMeeting.has(episode.id) || tickedIds.includes(episode.id)}
                    tabIndex={-1}
                    disableRipple
                    sx={{ p: 0.5, mr: 1 }}
                    slotProps={{ input: { 'aria-label': `Episode ${episode.number}` } }}
                  />
                  <ListItemText
                    primary={`${episode.number}. ${episode.title ?? `Episode ${episode.number}`}`}
                    secondary={noteFor(episode)}
                  />
                </ListItemButton>
              ))}
            </List>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {shown && (
          <Button
            size="small"
            startIcon={refreshing ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={handleRefresh}
            disabled={refreshing || submitting}
            title="Look for new seasons and episodes"
            sx={{ mr: 'auto' }}
          >
            Refresh
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleAdd}
          disabled={submitting || tickedIds.length === 0 || (isNewToClub && !chosenById)}
        >
          {tickedIds.length === 0
            ? 'Add'
            : tickedIds.length === 1
              ? 'Add 1 episode'
              : `Add ${tickedIds.length} episodes`}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
