import AddIcon from '@mui/icons-material/Add'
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
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState, type FormEvent } from 'react'
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom'
import { seasonsApi, episodesApi, seriesApi } from '../api/series'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import type { Episode, RatingScale } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { InlineRatingEditor } from '../components/InlineRatingEditor'
import { ReviewsList } from '../components/ReviewsList'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { digitsOf } from '../hooks/useSeasonNumbers'
import { episodeCode } from '../utils/episode'
import { visibleRatingMembers } from '../utils/members'
import { resolveTitle } from '../utils/title'

export function SeasonDetailPage() {
  const { seasonId } = useParams<{ seasonId: string }>()
  const { member: viewer } = useAuth()
  const [searchParams] = useSearchParams()
  const clubId = searchParams.get('clubId')

  const {
    data: episodes,
    loading,
    error,
    reload,
    silentReload,
  } = useAsync(() => seasonsApi.listEpisodes(seasonId!), [seasonId])
  const { data: siblingSeasons } = useAsync(() => seasonsApi.listSiblings(seasonId!), [seasonId])
  const season = siblingSeasons?.find((s) => s.id === seasonId)
  const seasonDigits = siblingSeasons?.length ? digitsOf(Math.max(...siblingSeasons.map((s) => s.number))) : undefined
  const episodeDigits = episodes?.length ? digitsOf(Math.max(...episodes.map((e) => e.number))) : undefined
  const { data: series } = useAsync(
    () => (season ? seriesApi.get(season.seriesId) : Promise.resolve(null)),
    [season?.seriesId],
  )
  const { data: clubSeries } = useAsync(() => (clubId ? seriesApi.list(clubId) : Promise.resolve([])), [clubId])
  const pick = clubSeries?.find((s) => s.globalSeriesId === season?.seriesId)
  const { data: club, silentReload: silentReloadClub } = useAsync(
    () => (clubId ? clubsApi.get(clubId) : Promise.resolve(null)),
    [clubId],
  )
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => (clubId ? clubsApi.getRatingScales(clubId) : Promise.resolve([])),
    [clubId],
  )
  const {
    data: reviews,
    reload: reloadReviews,
    silentReload: silentReloadReviews,
  } = useAsync(() => (clubId ? seasonsApi.listReviews(seasonId!, clubId) : Promise.resolve([])), [seasonId, clubId])
  const myReview = reviews?.find((r) => r.memberId === viewer?.id)
  useSmartPolling(() => {
    silentReload()
    silentReloadClub()
    silentReloadScales()
    silentReloadReviews()
  }, 7500)

  const [episodeNumber, setEpisodeNumber] = useState('')
  const [episodeTitle, setEpisodeTitle] = useState('')
  const [meetingId, setMeetingId] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const handleAddEpisode = async (event: FormEvent) => {
    event.preventDefault()
    setActionError(null)
    try {
      await seasonsApi.addEpisode(seasonId!, Number(episodeNumber), episodeTitle || undefined, meetingId || undefined)
      setEpisodeNumber('')
      setEpisodeTitle('')
      setMeetingId('')
      reload()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Any club member may correct any other member's quality/sentiment pick (see SeasonService.rateQuality's own
  // doc comment) -- memberId is whichever ReviewsList row was clicked, not always the viewer's own.
  const handleSaveSeasonQuality = async (memberId: string, optionId: string | null) => {
    await seasonsApi.rateQuality(seasonId!, optionId, memberId)
    reloadReviews()
  }

  const handleSaveSeasonSentiment = async (memberId: string, optionId: string | null) => {
    await seasonsApi.rateSentiment(seasonId!, optionId, memberId)
    reloadReviews()
  }

  // Comment stays self-only -- the combined PUT is still the only endpoint that can touch it, so this passes the
  // viewer's *current* quality/sentiment through unchanged to avoid clobbering them.
  const handleSaveSeasonComment = async (comment: string | null) => {
    await seasonsApi.rate(
      seasonId!,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
    reloadReviews()
  }

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {series && (
          <Button component={RouterLink} to={`/series/${series.id}${clubId ? `?clubId=${clubId}` : ''}`} sx={{ mb: 2 }}>
            &larr; Back to{' '}
            {resolveTitle(
              {
                ...series,
                customTitle: pick?.customTitle ?? null,
                displayTitlePreference: pick?.displayTitlePreference ?? 'ORIGINAL',
                displayLanguageCode: pick?.displayLanguageCode ?? null,
              },
              club ?? { preferredLanguages: [], ignoredLanguages: [] },
            )}
          </Button>
        )}
        <Typography variant="h4" gutterBottom>
          Season
        </Typography>

        {actionError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {actionError}
          </Alert>
        )}

        {clubId && (
          <>
            <Typography variant="subtitle1" gutterBottom>
              Reviews
            </Typography>
            <ReviewsList
              reviews={reviews ?? []}
              scales={scales ?? []}
              members={visibleRatingMembers(club?.members ?? [], viewer !== null)}
              viewerMemberId={viewer?.id}
              onSaveQuality={handleSaveSeasonQuality}
              onSaveSentiment={handleSaveSeasonSentiment}
              onSaveComment={handleSaveSeasonComment}
            />
          </>
        )}

        <Typography variant="h6" sx={{ mt: 4 }} gutterBottom>
          Episodes
        </Typography>
        <Stack spacing={1}>
          {episodes?.length === 0 && <Typography color="text.secondary">No episodes yet.</Typography>}
          {episodes
            ?.sort((a, b) => a.number - b.number)
            .map((episode) => (
              <EpisodeRow
                key={episode.id}
                episode={episode}
                seasonNumber={season?.number}
                seasonDigits={seasonDigits}
                episodeDigits={episodeDigits}
                clubId={clubId}
                scales={scales ?? []}
                onChange={reload}
              />
            ))}
        </Stack>

        {viewer && (
          <Box component="form" onSubmit={handleAddEpisode} sx={{ mt: 3 }}>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
              <TextField
                label="Number"
                type="number"
                size="small"
                value={episodeNumber}
                onChange={(e) => setEpisodeNumber(e.target.value)}
                required
                sx={{ width: 100 }}
              />
              <TextField
                label="Title (optional)"
                size="small"
                value={episodeTitle}
                onChange={(e) => setEpisodeTitle(e.target.value)}
              />
              <TextField
                label="Meeting ID (optional)"
                size="small"
                value={meetingId}
                onChange={(e) => setMeetingId(e.target.value)}
              />
              <Button type="submit" variant="contained" startIcon={<AddIcon />}>
                Add episode
              </Button>
            </Stack>
          </Box>
        )}
      </AsyncState>
    </Box>
  )
}

export function EpisodeRow({
  episode,
  seasonNumber,
  seasonDigits,
  episodeDigits,
  clubId,
  scales,
  onChange,
}: {
  episode: Episode
  seasonNumber: number | undefined
  seasonDigits: number | undefined
  episodeDigits: number | undefined
  clubId: string | null
  scales: RatingScale[]
  onChange: () => void
}) {
  const { member: viewer } = useAuth()
  const { data: myReview, reload: reloadMyReview } = useAsync(
    () => (clubId ? episodesApi.getMyReview(episode.id, clubId) : Promise.resolve(null)),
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

  const handleSaveQuality = async (optionId: string | null) => {
    await episodesApi.rateQuality(episode.id, optionId)
    reloadMyReview()
  }

  const handleSaveSentiment = async (optionId: string | null) => {
    await episodesApi.rateSentiment(episode.id, optionId)
    reloadMyReview()
  }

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
          <Typography sx={{ flexGrow: 1 }}>
            {episodeCode(seasonNumber, episode.number, seasonDigits, episodeDigits)}
            {episode.title ? ` — ${episode.title}` : ''}
          </Typography>
          {episode.airDate && <Chip size="small" label={episode.airDate} />}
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
          {episode.overview && (
            <Typography variant="body2" color="text.secondary">
              {episode.overview}
            </Typography>
          )}
          {viewer && (
            <IconButton size="small" onClick={handleRefresh} title="Refresh metadata" sx={{ alignSelf: 'flex-start' }}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          )}
          <InlineRatingEditor
            scales={scales}
            memberName={viewer?.name ?? ''}
            qualityOptionId={myReview?.qualityOptionId ?? null}
            sentimentOptionId={myReview?.sentimentOptionId ?? null}
            editable={Boolean(viewer && clubId)}
            onSaveQuality={handleSaveQuality}
            onSaveSentiment={handleSaveSentiment}
            initialComment={myReview?.comment}
            onSaveComment={handleSaveComment}
          />
        </Stack>
      </AccordionDetails>
    </Accordion>
  )
}
