import BookmarkAddIcon from '@mui/icons-material/BookmarkAdd'
import DeleteIcon from '@mui/icons-material/Delete'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LinkIcon from '@mui/icons-material/Link'
import RefreshIcon from '@mui/icons-material/Refresh'
import TranslateIcon from '@mui/icons-material/Translate'
import {
  Alert,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useState, type FormEvent } from 'react'
import { moviesApi } from '../../api/movies'
import { mediaItemsApi } from '../../api/mediaItems'
import { watchlistApi } from '../../api/watchlist'
import { ApiError } from '../../api/client'
import type { ClubMember, Movie, RatingScale, TmdbSearchResult } from '../../api/types'
import { AsyncState } from '../../components/AsyncState'
import { CountryFlags } from '../../components/CountryFlags'
import { ImdbLink } from '../../components/ImdbLink'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { MemberAutocomplete } from '../../components/MemberAutocomplete'
import { MemberBadge } from '../../components/MemberBadge'
import { ReviewsList } from '../../components/ReviewsList'
import { TmdbSearchAutocomplete } from '../../components/TmdbSearchAutocomplete'
import { useAuth } from '../../auth/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useContainerWidth } from '../../hooks/useContainerWidth'
import { useSmartPolling } from '../../hooks/useSmartPolling'
import { useTranslations } from '../../hooks/useTranslations'
import { formatDuration } from '../../utils/duration'
import { visibleRatingMembers } from '../../utils/members'
import { ratingLabel } from '../../utils/rating'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../../utils/title'
import { ImdbScore } from './ImdbScore'
import { WatchLink } from './WatchLink'

const COLLAPSED_POSTER_WIDTH = 64
const EXPANDED_POSTER_WIDTH = 350
// Below this next to the full-size poster, the poster shrinks instead of squeezing the info.
const MIN_INFO_WIDTH = 220
const ROW_GAP_PX = 16 // matches the row Stack's spacing={2}

export function MovieSection({
  meetingId,
  clubId,
  scales,
  members,
  languagePrefs,
  onPicksChange,
  showAddForm,
  onCloseAddForm,
}: {
  meetingId: string
  clubId: string
  scales: RatingScale[]
  members: ClubMember[]
  languagePrefs: LanguagePreferences
  onPicksChange: () => void
  showAddForm: boolean
  onCloseAddForm: () => void
}) {
  const { data: movies, loading, error, reload, silentReload } = useAsync(() => moviesApi.list(meetingId), [meetingId])
  useSmartPolling(silentReload, 7500)
  // The add Dialog stays mounted even when hiding the section, since it's the only way to add the first movie.
  const isEmpty = !loading && !error && (movies?.length ?? 0) === 0
  // Pre-expand once the list is wide enough for two expanded posters side by side, rather than an arbitrary
  // pixel breakpoint disconnected from the actual poster size.
  const [listRef, listWidth] = useContainerWidth<HTMLDivElement>()
  const defaultExpanded = listWidth >= 2 * EXPANDED_POSTER_WIDTH
  const { member: viewer } = useAuth()
  const [selectedResult, setSelectedResult] = useState<TmdbSearchResult | null>(null)
  const [chosenByMemberId, setChosenByMemberId] = useState<string | null>(viewer?.id ?? null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const handleChange = () => {
    reload()
    onPicksChange()
  }

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedResult || !chosenByMemberId) return
    setSubmitError(null)
    try {
      await moviesApi.addByTmdbId(meetingId, selectedResult.tmdbId, chosenByMemberId)
      setSelectedResult(null)
      handleChange()
      onCloseAddForm()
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
            Movies
          </Typography>

          <AsyncState loading={loading} error={error}>
            <Stack ref={listRef} spacing={1}>
              {movies?.map((movie) => (
                <MovieItem
                  key={movie.id}
                  movie={movie}
                  clubId={clubId}
                  scales={scales}
                  members={members}
                  languagePrefs={languagePrefs}
                  onChange={handleChange}
                  defaultExpanded={defaultExpanded}
                />
              ))}
            </Stack>
          </AsyncState>
        </>
      )}

      <Dialog open={showAddForm} onClose={onCloseAddForm} fullWidth maxWidth="sm">
        <DialogTitle>Add a movie</DialogTitle>
        <DialogContent>
          <Box component="form" onSubmit={handleAdd} sx={{ mt: 1 }}>
            {submitError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {submitError}
              </Alert>
            )}
            <Stack spacing={1}>
              <TmdbSearchAutocomplete
                search={moviesApi.search}
                value={selectedResult}
                onChange={setSelectedResult}
                label="Search movies by title, TMDb ID or IMDb link"
              />
              <MemberAutocomplete
                members={members}
                value={chosenByMemberId}
                onChange={setChosenByMemberId}
                label="Add to"
                fullWidth
              />
              <Button type="submit" variant="contained" disabled={!selectedResult || !chosenByMemberId}>
                Add
              </Button>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>
    </Box>
  )
}

/** 'LANGUAGE' picks the specific translation via a separate dropdown (`selectedLanguageCode` in `MovieItem`)
 * rather than one radio per translation, keeping this radio group a fixed 3 options. */
type TitleMode = 'ORIGINAL' | 'CUSTOM' | 'LANGUAGE'

function titleModeFor(movie: Movie): TitleMode {
  if (movie.displayTitlePreference === 'CUSTOM') return 'CUSTOM'
  if (movie.displayTitlePreference === 'LANGUAGE') return 'LANGUAGE'
  return 'ORIGINAL'
}

function MovieItem({
  movie,
  clubId,
  scales,
  members,
  languagePrefs,
  onChange,
  defaultExpanded,
}: {
  movie: Movie
  clubId: string
  scales: RatingScale[]
  members: ClubMember[]
  languagePrefs: LanguagePreferences
  onChange: () => void
  defaultExpanded: boolean
}) {
  const { member: viewer } = useAuth()
  const {
    data: reviews,
    reload: reloadReviews,
    silentReload: silentReloadReviews,
  } = useAsync(() => moviesApi.listReviews(movie.id), [movie.id])
  useSmartPolling(silentReloadReviews, 7500)
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [wasDefaultExpanded, setWasDefaultExpanded] = useState(defaultExpanded)
  if (defaultExpanded !== wasDefaultExpanded) {
    setWasDefaultExpanded(defaultExpanded)
    if (defaultExpanded) setExpanded(true)
  }
  const [rowRef, rowWidth] = useContainerWidth<HTMLDivElement>()

  const fitsFullPoster = rowWidth === 0 || rowWidth >= EXPANDED_POSTER_WIDTH + MIN_INFO_WIDTH + ROW_GAP_PX
  const expandedPosterWidth = fitsFullPoster ? EXPANDED_POSTER_WIDTH : Math.max(104, Math.round(rowWidth / 3))
  const posterWidth = expanded ? expandedPosterWidth : COLLAPSED_POSTER_WIDTH

  const [titleMode, setTitleMode] = useState<TitleMode>(() => titleModeFor(movie))
  const [customTitle, setCustomTitle] = useState(movie.customTitle ?? '')
  const [selectedLanguageCode, setSelectedLanguageCode] = useState(movie.displayLanguageCode ?? '')
  const [watchLink, setWatchLink] = useState(movie.watchLink ?? '')
  const [titleDialogOpen, setTitleDialogOpen] = useState(false)
  const [watchLinkDialogOpen, setWatchLinkDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const translations = useTranslations(
    'movie',
    movie.id,
    movie.translations,
    needsTranslations(movie, languagePrefs) || titleDialogOpen,
  )
  const title = resolveTitle({ ...movie, translations }, languagePrefs)
  const imdbRating = ratingLabel(movie)
  const summary = [movie.year, movie.runtimeMinutes ? formatDuration(movie.runtimeMinutes) : null]
    .filter(Boolean)
    .join(' · ')
  const chooser = members.find((m) => m.memberId === movie.chosenById)
  const myReview = reviews?.find((r) => r.memberId === viewer?.id)
  const ratingMembers = visibleRatingMembers(members, viewer !== null)

  const handleOpenWatchLinkDialog = () => {
    setWatchLink(movie.watchLink ?? '')
    setWatchLinkDialogOpen(true)
  }

  const handleOpenTitleDialog = () => {
    setTitleMode(titleModeFor(movie))
    setCustomTitle(movie.customTitle ?? '')
    setSelectedLanguageCode(movie.displayLanguageCode ?? '')
    setTitleDialogOpen(true)
  }

  const handleSaveTitle = async () => {
    setError(null)
    try {
      if (titleMode === 'CUSTOM') {
        await moviesApi.update(movie.id, { customTitle: customTitle || undefined, preference: 'CUSTOM' })
      } else if (titleMode === 'LANGUAGE') {
        if (!selectedLanguageCode) return
        await moviesApi.update(movie.id, { preference: 'LANGUAGE', languageCode: selectedLanguageCode })
      } else {
        await moviesApi.update(movie.id, { preference: 'ORIGINAL' })
      }
      onChange()
      setTitleDialogOpen(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveWatchLink = async () => {
    setError(null)
    try {
      await moviesApi.update(movie.id, { watchLink: watchLink.trim() })
      onChange()
      setWatchLinkDialogOpen(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleRefresh = async () => {
    if (!movie.mediaItemId) return
    setError(null)
    try {
      await mediaItemsApi.refreshMetadata(movie.mediaItemId)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleDelete = async () => {
    setError(null)
    try {
      await moviesApi.remove(movie.id)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleAddToWatchlist = async () => {
    if (!movie.tmdbId) return
    setError(null)
    try {
      await watchlistApi.add(clubId, 'MOVIE', movie.tmdbId)
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveQuality = async (memberId: string, optionId: string | null) => {
    await moviesApi.rateQuality(movie.id, optionId, memberId)
    reloadReviews()
  }

  const handleSaveSentiment = async (memberId: string, optionId: string | null) => {
    await moviesApi.rateSentiment(movie.id, optionId, memberId)
    reloadReviews()
  }

  // No comment-only endpoint exists -- pass the current quality/sentiment through unchanged so this can't
  // clobber whatever handleSaveQuality/handleSaveSentiment already saved.
  const handleSaveComment = async (comment: string | null) => {
    await moviesApi.rate(
      movie.id,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
    reloadReviews()
  }

  return (
    <Box sx={{ pb: 1.5, borderBottom: '1px solid', borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}

      {/* Only shown once expanded, above the poster, so they don't compete with the poster/text for space below. */}
      <Collapse in={expanded}>
        {viewer && (
          <Stack direction="row" spacing={0.5} sx={{ mb: 1, flexWrap: 'wrap' }}>
            <IconButton size="small" onClick={handleOpenTitleDialog} title="Title">
              <TranslateIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" onClick={handleOpenWatchLinkDialog} title="Edit watch link">
              <LinkIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" onClick={handleRefresh} disabled={!movie.mediaItemId} title="Refresh metadata">
              <RefreshIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" onClick={handleAddToWatchlist} disabled={!movie.tmdbId} title="Add to watchlist">
              <BookmarkAddIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" onClick={handleDelete} title="Delete pick">
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Stack>
        )}
      </Collapse>

      <Stack ref={rowRef} direction="row" spacing={2}>
        {/* One poster element total -- width just grows on expand, no separate image for the expanded state. */}
        <Stack spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
          {movie.posterUrl ? (
            <Box
              component="img"
              src={movie.posterUrl}
              alt=""
              onClick={() => setExpanded((prev) => !prev)}
              sx={{
                width: posterWidth,
                aspectRatio: '2 / 3',
                objectFit: 'cover',
                borderRadius: 1,
                cursor: 'pointer',
                transition: 'width 0.2s ease-in-out',
              }}
            />
          ) : (
            <Box
              onClick={() => setExpanded((prev) => !prev)}
              sx={{
                width: posterWidth,
                aspectRatio: '2 / 3',
                borderRadius: 1,
                bgcolor: 'action.hover',
                cursor: 'pointer',
                transition: 'width 0.2s ease-in-out',
              }}
            />
          )}
        </Stack>

        <Stack spacing={0.5} sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack
            direction="row"
            useFlexGap
            spacing={1}
            sx={{ alignItems: 'center', cursor: 'pointer' }}
            onClick={() => setExpanded((prev) => !prev)}
          >
            <MemberBadge member={chooser} />
            <Typography sx={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</Typography>
            <CountryFlags codes={movie.originCountry} />
            <ExpandMoreIcon
              fontSize="small"
              color="action"
              sx={{ ml: 'auto', ...(expanded && { transform: 'rotate(180deg)' }), transition: 'transform 0.2s' }}
            />
          </Stack>

          <Collapse in={!expanded}>
            <Typography variant="body2" color="text.secondary">
              {summary && `${summary} · `}
              <ImdbScore imdbId={movie.imdbId} rating={imdbRating} />
            </Typography>
            <Stack direction="row" useFlexGap spacing={1.5} sx={{ flexWrap: 'wrap', mt: 1 }}>
              {ratingMembers.map((m) => {
                const review = reviews?.find((r) => r.memberId === m.memberId)
                return (
                  <Stack key={m.memberId} direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <MemberBadge member={m} />
                    <InlineRatingEditor
                      scales={scales}
                      memberName={m.name}
                      memberColor={m.color}
                      qualityOptionId={review?.qualityOptionId ?? null}
                      sentimentOptionId={review?.sentimentOptionId ?? null}
                      editable={viewer !== null}
                      commentEditable={m.memberId === viewer?.id}
                      onSaveQuality={(optionId) => handleSaveQuality(m.memberId, optionId)}
                      onSaveSentiment={(optionId) => handleSaveSentiment(m.memberId, optionId)}
                      initialComment={review?.comment}
                      onSaveComment={handleSaveComment}
                      align="left"
                    />
                  </Stack>
                )
              })}
            </Stack>
          </Collapse>

          {viewer && movie.watchLink?.trim() && (
            <Box sx={{ pt: 0.5 }}>
              <WatchLink value={movie.watchLink} />
            </Box>
          )}

          <Collapse in={expanded}>
            <Stack spacing={1.25} sx={{ maxWidth: 500, mt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  Year:
                </Box>{' '}
                {movie.year ?? '—'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  IMDb rating:
                </Box>{' '}
                <ImdbScore imdbId={movie.imdbId} rating={imdbRating} />
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  Director:
                </Box>{' '}
                {movie.director ? (
                  movie.directorImdbId ? (
                    <ImdbLink imdbId={movie.directorImdbId} kind="name" variant="text">
                      {movie.director}
                    </ImdbLink>
                  ) : (
                    movie.director
                  )
                ) : (
                  '—'
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  Runtime:
                </Box>{' '}
                {movie.runtimeMinutes ? formatDuration(movie.runtimeMinutes) : '—'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  Genre:
                </Box>{' '}
                {movie.genre && movie.genre.length > 0 ? movie.genre.join(', ') : '—'}
              </Typography>
              <ReviewsList
                reviews={reviews ?? []}
                scales={scales}
                members={ratingMembers}
                viewerMemberId={viewer?.id}
                onSaveQuality={handleSaveQuality}
                onSaveSentiment={handleSaveSentiment}
                onSaveComment={handleSaveComment}
              />
            </Stack>
          </Collapse>
        </Stack>
      </Stack>

      <Dialog open={titleDialogOpen} onClose={() => setTitleDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Title</DialogTitle>
        <DialogContent>
          <RadioGroup value={titleMode} onChange={(e) => setTitleMode(e.target.value as TitleMode)} sx={{ mt: 1 }}>
            <FormControlLabel value="ORIGINAL" control={<Radio />} label="Default" />

            <FormControlLabel value="CUSTOM" control={<Radio />} label="Custom" />
            {titleMode === 'CUSTOM' && (
              <TextField
                label="Custom title"
                size="small"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                fullWidth
                autoFocus
                sx={{ ml: 4, mt: 0.5, mb: 1, width: 'auto' }}
              />
            )}

            <FormControlLabel
              value="LANGUAGE"
              control={<Radio />}
              label="Language"
              disabled={translations.length === 0}
            />
            {titleMode === 'LANGUAGE' && (
              <Select
                size="small"
                displayEmpty
                value={selectedLanguageCode}
                onChange={(e) => setSelectedLanguageCode(e.target.value)}
                sx={{ ml: 4, mt: 0.5, mb: 1 }}
              >
                <MenuItem value="" disabled>
                  <em>Choose a language</em>
                </MenuItem>
                {translations.map((t) => (
                  <MenuItem key={`${t.languageCode}-${t.countryCode}`} value={t.languageCode}>
                    {t.title} ({t.englishName})
                  </MenuItem>
                ))}
              </Select>
            )}
          </RadioGroup>
          <Stack sx={{ mt: 1 }}>
            <Button
              variant="contained"
              onClick={handleSaveTitle}
              disabled={titleMode === 'LANGUAGE' && !selectedLanguageCode}
              sx={{ alignSelf: 'flex-start' }}
            >
              Save
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={watchLinkDialogOpen} onClose={() => setWatchLinkDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Edit watch link</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <TextField
              label="Watch link"
              size="small"
              value={watchLink}
              onChange={(e) => setWatchLink(e.target.value)}
              fullWidth
            />
            <Button variant="contained" onClick={handleSaveWatchLink}>
              Save
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </Box>
  )
}
