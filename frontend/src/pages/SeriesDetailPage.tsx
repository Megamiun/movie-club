import AddIcon from '@mui/icons-material/Add'
import RefreshIcon from '@mui/icons-material/Refresh'
import { Alert, Box, Button, Chip, IconButton, List, ListItemButton, ListItemText, MenuItem, Select, Stack, TextField, Typography } from '@mui/material'
import { useEffect, useState, type FormEvent } from 'react'
import { Link as RouterLink, useParams } from 'react-router-dom'
import { seriesApi } from '../api/series'
import { mediaItemsApi } from '../api/mediaItems'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { LanguagePickerDialog } from '../components/LanguagePickerDialog'
import { ReviewsList } from '../components/ReviewsList'
import { useAuth } from '../auth/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { ratingLabel } from '../utils/rating'
import { resolveTitle } from '../utils/title'

export function SeriesDetailPage() {
  const { seriesId } = useParams<{ seriesId: string }>()
  const { member: viewer } = useAuth()
  const { data: series, loading, error, reload, silentReload } = useAsync(() => seriesApi.get(seriesId!), [seriesId])
  const { data: seasons, reload: reloadSeasons, silentReload: silentReloadSeasons } = useAsync(() => seriesApi.listSeasons(seriesId!), [seriesId])
  const { data: club, silentReload: silentReloadClub } = useAsync(
    () => (series ? clubsApi.get(series.clubId) : Promise.resolve(null)),
    [series?.clubId],
  )
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => (series ? clubsApi.getRatingScales(series.clubId) : Promise.resolve([])),
    [series?.clubId],
  )
  const { data: reviews, reload: reloadReviews, silentReload: silentReloadReviews } = useAsync(
    () => seriesApi.listReviews(seriesId!),
    [seriesId],
  )
  const myReview = reviews?.find((r) => r.memberId === viewer?.id)
  useSmartPolling(() => {
    silentReload()
    silentReloadSeasons()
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

  useEffect(() => {
    if (series) {
      setCustomTitle(series.customTitle ?? '')
      setPreference(series.displayTitlePreference === 'CUSTOM' ? 'CUSTOM' : 'ORIGINAL')
    }
  }, [series])

  const handleUpdateTitle = async () => {
    setActionError(null)
    try {
      await seriesApi.updateDisplayTitle(seriesId!, preference, customTitle || undefined)
      reload()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handlePickLanguage = async (languageCode: string) => {
    setActionError(null)
    try {
      await seriesApi.updateDisplayTitle(seriesId!, 'LANGUAGE', undefined, languageCode)
      reload()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleRefresh = async () => {
    if (!series?.mediaItemId) return
    setActionError(null)
    try {
      await mediaItemsApi.refreshMetadata(series.mediaItemId)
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

  // Comment stays self-only (no targetMemberId) -- the combined PUT is still the only endpoint that can touch a
  // comment at all, so this passes the viewer's *current* quality/sentiment through unchanged to avoid
  // clobbering them.
  const handleSaveComment = async (comment: string | null) => {
    await seriesApi.rate(seriesId!, myReview?.qualityOptionId ?? undefined, myReview?.sentimentOptionId ?? undefined, comment ?? undefined)
    reloadReviews()
  }

  const handleImportSeasons = async () => {
    setActionError(null)
    setImportMessage(null)
    try {
      const { created } = await seriesApi.importSeasons(seriesId!)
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

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        {series && (
          <>
            <Button component={RouterLink} to={`/clubs/${series.clubId}/series`} sx={{ mb: 2 }}>
              &larr; Back to series
            </Button>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h4" gutterBottom>
                {resolveTitle(series, club ?? { preferredLanguages: [], ignoredLanguages: [] })}
              </Typography>
              <ImdbLink imdbId={series.imdbId} />
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
              {series.year && <Chip size="small" label={series.year} />}
              {series.creator && <Chip size="small" label={`Created by ${series.creator}`} />}
              {ratingLabel(series) && <Chip size="small" label={ratingLabel(series)} />}
              {series.displayTitlePreference === 'LANGUAGE' && series.displayLanguageCode && (
                <Chip size="small" label={series.displayLanguageCode} />
              )}
            </Stack>

            {actionError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {actionError}
              </Alert>
            )}

            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 3 }}>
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
                translations={series.translations}
                selectedLanguageCode={series.displayTitlePreference === 'LANGUAGE' ? series.displayLanguageCode : null}
                onSelect={handlePickLanguage}
              />
              <IconButton size="small" onClick={handleRefresh} disabled={!series.mediaItemId} title="Refresh metadata">
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Stack>

            <Typography variant="subtitle1" gutterBottom>
              Reviews
            </Typography>
            <ReviewsList
              reviews={reviews ?? []}
              scales={scales ?? []}
              members={club?.members ?? []}
              viewerMemberId={viewer?.id}
              onSaveQuality={handleSaveQuality}
              onSaveSentiment={handleSaveSentiment}
              onSaveComment={handleSaveComment}
            />

            <Stack direction="row" spacing={1} sx={{ mt: 4, alignItems: 'center' }}>
              <Typography variant="h6" gutterBottom sx={{ mb: 0 }}>
                Seasons
              </Typography>
              <IconButton size="small" onClick={handleImportSeasons} title="Refresh seasons/episodes from TMDB">
                <RefreshIcon fontSize="small" />
              </IconButton>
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
                    to={`/seasons/${season.id}?seriesId=${series.id}`}
                    divider
                  >
                    <ListItemText primary={`Season ${season.number}${season.title ? ` — ${season.title}` : ''}`} />
                  </ListItemButton>
                ))}
            </List>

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
          </>
        )}
      </AsyncState>
    </Box>
  )
}
