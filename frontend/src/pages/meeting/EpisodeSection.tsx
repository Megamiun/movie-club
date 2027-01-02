import LinkOffIcon from '@mui/icons-material/LinkOff'
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd'
import RefreshIcon from '@mui/icons-material/Refresh'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material'
import { useState, type FormEvent } from 'react'
import { episodesApi } from '../../api/series'
import { ApiError } from '../../api/client'
import type {
  Episode,
  EpisodeSearchResult,
  MeetingEpisodePick,
  RatingScale,
  Series,
  Translation,
} from '../../api/types'
import { AsyncState } from '../../components/AsyncState'
import { EpisodeSearchAutocomplete } from '../../components/EpisodeSearchAutocomplete'
import { ImdbLink } from '../../components/ImdbLink'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { useAuth } from '../../auth/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useSmartPolling } from '../../hooks/useSmartPolling'
import { useSeasonNumbers, type SeasonCodeInfo } from '../../hooks/useSeasonNumbers'
import { useTranslations } from '../../hooks/useTranslations'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'
import { formatDuration } from '../../utils/duration'
import { episodeCode } from '../../utils/episode'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../../utils/title'

export function EpisodeSection({
  meetingId,
  clubId,
  scales,
  languagePrefs,
  picks,
  onPicksChange,
  showAddForm,
  onCloseAddForm,
}: {
  meetingId: string
  clubId: string
  scales: RatingScale[]
  languagePrefs: LanguagePreferences
  /** Names the series of each episode, which `Episode` doesn't carry. */
  picks: MeetingEpisodePick[]
  onPicksChange: () => void
  showAddForm: boolean
  onCloseAddForm: () => void
}) {
  const { member } = useAuth()
  const {
    data: episodes,
    loading,
    error,
    reload,
    silentReload,
  } = useAsync(() => episodesApi.listForMeeting(meetingId), [meetingId])
  const {
    data: suggestions,
    reload: reloadSuggestions,
    silentReload: silentReloadSuggestions,
  } = useAsync(() => episodesApi.nextSuggestions(clubId), [clubId])
  useSmartPolling(() => {
    silentReload()
    silentReloadSuggestions()
  }, 7500)
  const seasonNumbers = useSeasonNumbers((episodes ?? []).map((episode) => episode.seasonId))
  const [selectedEpisode, setSelectedEpisode] = useState<EpisodeSearchResult | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  // Unlike MovieSection, "Up next" suggestions alone still justify a heading, so this only counts as empty when
  // there's neither an episode nor a suggestion.
  const isEmpty = !loading && !error && (episodes?.length ?? 0) === 0 && (suggestions?.length ?? 0) === 0

  const handleChange = () => {
    reload()
    reloadSuggestions()
    onPicksChange()
  }

  const handleAssign = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedEpisode) return
    setSubmitError(null)
    try {
      await episodesApi.assignToMeeting(selectedEpisode.episodeId, meetingId)
      setSelectedEpisode(null)
      handleChange()
      onCloseAddForm()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleQuickAssign = async (episodeId: string) => {
    setSubmitError(null)
    try {
      await episodesApi.assignToMeeting(episodeId, meetingId)
      handleChange()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box>
      {!isEmpty && (
        <>
          <Divider sx={{ mb: 3 }} />
          <Typography variant="h6" gutterBottom>
            Episodes
          </Typography>

          <AsyncState loading={loading} error={error}>
            <Stack spacing={1}>
              {episodes?.map((episode) => (
                <EpisodeItem
                  key={episode.id}
                  episode={episode}
                  seasonCode={seasonNumbers?.get(episode.seasonId)}
                  meetingId={meetingId}
                  clubId={clubId}
                  scales={scales}
                  series={picks.find((pick) => pick.episode.id === episode.id)?.series ?? null}
                  languagePrefs={languagePrefs}
                  onChange={handleChange}
                />
              ))}
            </Stack>
          </AsyncState>

          {member && suggestions && suggestions.length > 0 && (
            <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                Up next:
              </Typography>
              {suggestions.map((suggestion) => (
                <Chip
                  key={suggestion.episodeId}
                  size="small"
                  icon={<PlaylistAddIcon fontSize="small" />}
                  label={`${resolveTitle(suggestion.series, languagePrefs)} ${episodeCode(suggestion.seasonNumber, suggestion.episodeNumber)}${suggestion.episodeTitle ? ` — ${suggestion.episodeTitle}` : ''}`}
                  onClick={() => handleQuickAssign(suggestion.episodeId)}
                />
              ))}
            </Stack>
          )}
        </>
      )}

      <Dialog open={showAddForm} onClose={onCloseAddForm} fullWidth maxWidth="sm">
        <DialogTitle>Add a series episode</DialogTitle>
        <DialogContent>
          <Box component="form" onSubmit={handleAssign} sx={{ mt: 1 }}>
            {submitError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {submitError}
              </Alert>
            )}
            <Stack spacing={1}>
              <EpisodeSearchAutocomplete
                clubId={clubId}
                value={selectedEpisode}
                onChange={setSelectedEpisode}
                languagePrefs={languagePrefs}
              />
              <Button type="submit" variant="contained">
                Assign to this meeting
              </Button>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>
    </Box>
  )
}

const NO_TRANSLATIONS: Translation[] = []

function useSeriesTitle(series: Series | null, languagePrefs: LanguagePreferences): string | null {
  const translations = useTranslations(
    'series',
    series?.id ?? '',
    series?.translations ?? NO_TRANSLATIONS,
    series !== null && needsTranslations(series, languagePrefs),
  )
  return series && resolveTitle({ ...series, translations }, languagePrefs)
}

function EpisodeItem({
  episode,
  seasonCode,
  meetingId,
  clubId,
  scales,
  series,
  languagePrefs,
  onChange,
}: {
  episode: Episode
  seasonCode: SeasonCodeInfo | undefined
  meetingId: string
  clubId: string
  scales: RatingScale[]
  series: Series | null
  languagePrefs: LanguagePreferences
  onChange: () => void
}) {
  const { member: viewer } = useAuth()
  const { dateStyle } = useDateDisplay()
  const seriesTitle = useSeriesTitle(series, languagePrefs)
  const code = episodeCode(seasonCode?.number, episode.number, seasonCode?.seasonDigits, seasonCode?.episodeDigits)
  const { data: myReview, reload: reloadMyReview } = useAsync(
    () => episodesApi.getMyReview(episode.id, clubId),
    [episode.id, clubId],
  )
  const [error, setError] = useState<string | null>(null)

  const handleRefresh = async () => {
    setError(null)
    try {
      await episodesApi.refreshMetadata(episode.id)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleUnassign = async () => {
    setError(null)
    try {
      await episodesApi.unassignFromMeeting(episode.id, meetingId)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveQuality = async (optionId: string | null) => {
    await episodesApi.rateQuality(episode.id, optionId)
    reloadMyReview()
  }

  const handleSaveSentiment = async (optionId: string | null) => {
    await episodesApi.rateSentiment(episode.id, optionId)
    reloadMyReview()
  }

  // No comment-only endpoint exists (same as Movie) -- pass the current quality/sentiment through unchanged so a
  // comment-only save can't clobber whatever rateQuality/rateSentiment already saved.
  const handleSaveComment = async (comment: string | null) => {
    await episodesApi.rate(
      episode.id,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
    reloadMyReview()
  }

  return (
    <Accordion>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexGrow: 1 }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            {seriesTitle && <Typography sx={{ fontWeight: 500 }}>{seriesTitle}</Typography>}
            <Typography variant={seriesTitle ? 'body2' : 'body1'} color={seriesTitle ? 'text.secondary' : undefined}>
              {[
                episode.title ? `${code} — ${episode.title}` : code,
                episode.airDate && formatMeetingDate(episode.airDate, dateStyle),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          </Box>
          {episode.imdbId && <ImdbLink imdbId={episode.imdbId} />}
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Director: {episode.director ?? '—'} &middot; Runtime:{' '}
            {episode.runtimeMinutes ? formatDuration(episode.runtimeMinutes) : '—'}
          </Typography>
          {episode.overview && (
            <Typography variant="body2" color="text.secondary">
              {episode.overview}
            </Typography>
          )}
          {viewer && (
            <Stack direction="row" spacing={1}>
              <IconButton size="small" onClick={handleRefresh} title="Refresh metadata">
                <RefreshIcon fontSize="small" />
              </IconButton>
              <IconButton size="small" onClick={handleUnassign} title="Unassign from meeting">
                <LinkOffIcon fontSize="small" />
              </IconButton>
            </Stack>
          )}
          <InlineRatingEditor
            scales={scales}
            memberName={viewer?.name ?? ''}
            qualityOptionId={myReview?.qualityOptionId ?? null}
            sentimentOptionId={myReview?.sentimentOptionId ?? null}
            editable={Boolean(viewer)}
            onSaveQuality={handleSaveQuality}
            onSaveSentiment={handleSaveSentiment}
            initialComment={myReview?.comment}
            onSaveComment={handleSaveComment}
            align="left"
          />
        </Stack>
      </AccordionDetails>
    </Accordion>
  )
}
