import AddIcon from '@mui/icons-material/Add'
import RefreshIcon from '@mui/icons-material/Refresh'
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState, type FormEvent } from 'react'
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom'
import { seriesApi } from '../api/series'
import { mediaItemsApi } from '../api/mediaItems'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { LanguagePickerDialog } from '../components/LanguagePickerDialog'
import { ReviewsList } from '../components/ReviewsList'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { visibleRatingMembers } from '../utils/members'
import { ratingLabel } from '../utils/rating'
import { resolveTitle } from '../utils/title'

export function SeriesDetailPage() {
  const { seriesId } = useParams<{ seriesId: string }>()
  const [searchParams] = useSearchParams()
  const clubId = searchParams.get('clubId')
  const { member: viewer } = useAuth()

  const { data: catalog, loading, error, reload, silentReload } = useAsync(() => seriesApi.get(seriesId!), [seriesId])
  const {
    data: seasons,
    reload: reloadSeasons,
    silentReload: silentReloadSeasons,
  } = useAsync(() => seriesApi.listSeasons(seriesId!), [seriesId])
  const { data: clubSeries, silentReload: silentReloadClubSeries } = useAsync(
    () => (clubId ? seriesApi.list(clubId) : Promise.resolve([])),
    [clubId],
  )
  const pick = clubSeries?.find((s) => s.globalSeriesId === seriesId)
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
  } = useAsync(() => (clubId ? seriesApi.listReviews(seriesId!, clubId) : Promise.resolve([])), [seriesId, clubId])
  const myReview = reviews?.find((r) => r.memberId === viewer?.id)
  useSmartPolling(() => {
    silentReload()
    silentReloadSeasons()
    silentReloadClubSeries()
    silentReloadClub()
    silentReloadScales()
    silentReloadReviews()
  }, 7500)

  const [customTitle, setCustomTitle] = useState('')
  const [preference, setPreference] = useState<'ORIGINAL' | 'CUSTOM'>('ORIGINAL')
  const [seasonNumber, setSeasonNumber] = useState('')
  const [seasonTitle, setSeasonTitle] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [importMessage, setImportMessage] = useState<string | null>(null)

  const [syncedPick, setSyncedPick] = useState<typeof pick>()
  if (pick !== syncedPick) {
    setSyncedPick(pick)
    if (pick) {
      setCustomTitle(pick.customTitle ?? '')
      setPreference(pick.displayTitlePreference === 'CUSTOM' ? 'CUSTOM' : 'ORIGINAL')
    }
  }

  const canEditClubFields = Boolean(viewer && pick)

  const handleUpdateTitle = async () => {
    if (!clubId || !pick) return
    setActionError(null)
    try {
      await seriesApi.updateDisplayTitle(clubId, pick.id, preference, customTitle || undefined)
      silentReloadClubSeries()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handlePickLanguage = async (languageCode: string) => {
    if (!clubId || !pick) return
    setActionError(null)
    try {
      await seriesApi.updateDisplayTitle(clubId, pick.id, 'LANGUAGE', undefined, languageCode)
      silentReloadClubSeries()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleRefresh = async () => {
    if (!catalog?.mediaItemId) return
    setActionError(null)
    try {
      await mediaItemsApi.refreshMetadata(catalog.mediaItemId)
      reload()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Any club member may correct any other member's quality/sentiment pick (see SeriesService.rateQuality's own
  // doc comment) -- memberId is whichever ReviewsList row was clicked, not always the viewer's own.
  const handleSaveQuality = async (memberId: string, optionId: string | null) => {
    await seriesApi.rateQuality(seriesId!, optionId, memberId)
    reloadReviews()
  }

  const handleSaveSentiment = async (memberId: string, optionId: string | null) => {
    await seriesApi.rateSentiment(seriesId!, optionId, memberId)
    reloadReviews()
  }

  // Comment stays self-only -- the combined PUT is the only endpoint that touches it, so this passes quality/
  // sentiment through unchanged to avoid clobbering them.
  const handleSaveComment = async (comment: string | null) => {
    await seriesApi.rate(
      seriesId!,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
    reloadReviews()
  }

  const handleImportSeasons = async () => {
    if (!clubId || !pick) return
    setActionError(null)
    setImportMessage(null)
    try {
      const { created } = await seriesApi.importSeasons(clubId, pick.id)
      setImportMessage(created === 0 ? 'Everything TMDB has is already imported.' : `Imported ${created} new row(s).`)
      reloadSeasons()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleAddSeason = async (event: FormEvent) => {
    event.preventDefault()
    setActionError(null)
    try {
      await seriesApi.addSeason(seriesId!, Number(seasonNumber), seasonTitle || undefined)
      setSeasonNumber('')
      setSeasonTitle('')
      reloadSeasons()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const clubQuery = clubId ? `?clubId=${clubId}` : ''
  const displayed = catalog && {
    ...catalog,
    customTitle: pick?.customTitle ?? null,
    displayTitlePreference: pick?.displayTitlePreference ?? 'ORIGINAL',
    displayLanguageCode: pick?.displayLanguageCode ?? null,
  }

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {displayed && (
          <>
            <Button component={RouterLink} to={clubId ? `/clubs/${clubId}/series` : '/clubs'} sx={{ mb: 2 }}>
              &larr; Back to series
            </Button>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h4" gutterBottom>
                {resolveTitle(displayed, club ?? { preferredLanguages: [], ignoredLanguages: [] })}
              </Typography>
              <ImdbLink imdbId={displayed.imdbId} />
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
              {displayed.year && <Chip size="small" label={displayed.year} />}
              {displayed.creator && <Chip size="small" label={`Created by ${displayed.creator}`} />}
              {ratingLabel(displayed) && <Chip size="small" label={ratingLabel(displayed)} />}
              {displayed.displayTitlePreference === 'LANGUAGE' && displayed.displayLanguageCode && (
                <Chip size="small" label={displayed.displayLanguageCode} />
              )}
            </Stack>

            {actionError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {actionError}
              </Alert>
            )}

            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 3 }}>
              {canEditClubFields && (
                <>
                  <TextField
                    label="Custom title"
                    size="small"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                  <Select
                    size="small"
                    value={preference}
                    onChange={(e) => setPreference(e.target.value as 'ORIGINAL' | 'CUSTOM')}
                  >
                    <MenuItem value="ORIGINAL">ORIGINAL</MenuItem>
                    <MenuItem value="CUSTOM">CUSTOM</MenuItem>
                  </Select>
                  <Button size="small" variant="outlined" onClick={handleUpdateTitle}>
                    Save title
                  </Button>
                  <LanguagePickerDialog
                    translations={displayed.translations}
                    selectedLanguageCode={
                      displayed.displayTitlePreference === 'LANGUAGE' ? displayed.displayLanguageCode : null
                    }
                    onSelect={handlePickLanguage}
                  />
                </>
              )}
              {viewer && (
                <IconButton
                  size="small"
                  onClick={handleRefresh}
                  disabled={!displayed.mediaItemId}
                  title="Refresh metadata"
                >
                  <RefreshIcon fontSize="small" />
                </IconButton>
              )}
            </Stack>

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
                  onSaveQuality={handleSaveQuality}
                  onSaveSentiment={handleSaveSentiment}
                  onSaveComment={handleSaveComment}
                />
              </>
            )}

            <Stack direction="row" spacing={1} sx={{ mt: 4, alignItems: 'center' }}>
              <Typography variant="h6" gutterBottom sx={{ mb: 0 }}>
                Seasons
              </Typography>
              {canEditClubFields && (
                <IconButton size="small" onClick={handleImportSeasons} title="Refresh seasons/episodes from TMDB">
                  <RefreshIcon fontSize="small" />
                </IconButton>
              )}
            </Stack>
            {importMessage && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {importMessage}
              </Typography>
            )}
            <List>
              {seasons?.length === 0 && <Typography color="text.secondary">No seasons yet.</Typography>}
              {seasons
                ?.sort((a, b) => a.number - b.number)
                .map((season) => (
                  <ListItemButton
                    key={season.id}
                    component={RouterLink}
                    to={`/seasons/${season.id}${clubQuery}`}
                    divider
                  >
                    <ListItemText primary={`Season ${season.number}${season.title ? ` — ${season.title}` : ''}`} />
                  </ListItemButton>
                ))}
            </List>

            {viewer && (
              <Box component="form" onSubmit={handleAddSeason} sx={{ mt: 2 }}>
                <Stack direction="row" spacing={1}>
                  <TextField
                    label="Number"
                    type="number"
                    size="small"
                    value={seasonNumber}
                    onChange={(e) => setSeasonNumber(e.target.value)}
                    required
                    sx={{ width: 100 }}
                  />
                  <TextField
                    label="Title (optional)"
                    size="small"
                    value={seasonTitle}
                    onChange={(e) => setSeasonTitle(e.target.value)}
                    fullWidth
                  />
                  <Button type="submit" variant="contained" startIcon={<AddIcon />}>
                    Add season
                  </Button>
                </Stack>
              </Box>
            )}
          </>
        )}
      </AsyncState>
    </Box>
  )
}
