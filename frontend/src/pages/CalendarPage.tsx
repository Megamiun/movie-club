import IosShareIcon from '@mui/icons-material/IosShare'
import LiveTvIcon from '@mui/icons-material/LiveTv'
import MovieIcon from '@mui/icons-material/Movie'
import { Alert, Box, CircularProgress, IconButton, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import { meetingsApi } from '../api/meetings'
import type { MeetingEpisodePick, MeetingMoviePick, MeetingWithPicks, RatingScale } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { AsyncState } from '../components/AsyncState'
import { MediaTypeFilterButtons, type MediaTypeFilters } from '../components/MediaTypeFilterButtons'
import { useAsync } from '../hooks/useAsync'
import { useContainerWidth } from '../hooks/useContainerWidth'
import { useMeetingYears } from '../hooks/useMeetingYears'
import { useSeasonNumbers } from '../hooks/useSeasonNumbers'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { episodeCode } from '../utils/episode'
import { generateMonthShareImage } from '../utils/monthShareImage'
import { balancedColumns, chunkRows } from '../utils/posterGrid'
import { needsTranslations, resolveTitle } from '../utils/title'
import { cachedTranslations, fetchTranslations } from '../utils/translationsCache'

const MONTH_FORMATTER = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })

// Gap grows on phones (centered rows read cramped with the desktop spacing) -- kept as the two MUI spacing units
// actually applied below (gap: 3/2 => 24px/16px) rather than a separate pixel constant, so this can't drift from
// what's on screen.
const POSTER_GRID_GAP = 24

/** Which pick types the poster grid shows -- same independent show/hide toggle as the Meetings table (each can be
 * on/off on its own), not an either/or picker. A personal display preference, `localStorage`-persisted like the
 * Meetings table's own filters; defaults to movies only, unlike Meetings' movies-and-episodes-both default, since a
 * poster grid mixing two unrelated things at once by default is less useful than the table's row-based view. */
const CALENDAR_MEDIA_FILTERS_KEY = 'movieclub.calendarMediaFilters'

function loadCalendarMediaFilters(): MediaTypeFilters {
  try {
    const parsed = JSON.parse(localStorage.getItem(CALENDAR_MEDIA_FILTERS_KEY) ?? '{}')
    return { showMovies: parsed.showMovies ?? true, showEpisodes: parsed.showEpisodes ?? false }
  } catch {
    return { showMovies: true, showEpisodes: false }
  }
}

interface PosterCardInfo {
  key: string
  meetingId: string
  date: string
  title: string
  posterUrl: string | null
  isEpisode: boolean
  /** The viewer's own quality/sentiment emoji for this pick (whichever of the two have an emoji configured on the
   * rated option), in that order -- empty when unrated or when the rated option(s) have no emoji set. Only ever
   * drawn into the exported share image (see `monthShareImage.ts`), not shown on the on-screen `PosterCard`. */
  emojis: string[]
}

/** A visual, poster-first alternative to the Meetings table -- same underlying meeting data, grouped by calendar
 * month within the selected year instead of one row per pick. Episode cards fall back to their parent series'
 * poster (an episode has no poster of its own, see CLAUDE.md's MediaItem section) rather than going without art. */
export function CalendarPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const {
    years, effectiveYear, setSelectedYear,
    loading: yearsLoading, error: yearsError, silentReload: silentReloadYears,
  } = useMeetingYears(club.id)
  const { data: meetings, loading, error, silentReload } =
    useAsync(() => meetingsApi.list(club.id, effectiveYear), [club.id, effectiveYear])
  const { data: scales, silentReload: silentReloadScales } = useAsync(() => clubsApi.getRatingScales(club.id), [club.id])
  useSmartPolling(() => {
    silentReload()
    silentReloadScales()
    silentReloadYears()
  }, 5_000)
  const [mediaFilters, setMediaFilters] = useState(loadCalendarMediaFilters)
  const [sharingMonth, setSharingMonth] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [gridRef, gridWidth] = useContainerWidth<HTMLDivElement>()
  const gridGap = POSTER_GRID_GAP

  useEffect(() => {
    localStorage.setItem(CALENDAR_MEDIA_FILTERS_KEY, JSON.stringify(mediaFilters))
  }, [mediaFilters])

  // cardsFor runs outside any component render, so it can't call useTranslations -- this bumps a tick once a
  // background fetch resolves so the next render's cardsFor call picks the newly cached value up.
  const [, bumpTranslations] = useState(0)
  useEffect(() => {
    if (!meetings) return
    for (const meeting of meetings) {
      for (const pick of meeting.movies) {
        if (needsTranslations(pick.movie, club) && pick.movie.translations.length === 0 && !cachedTranslations('movie', pick.movie.id)) {
          fetchTranslations('movie', pick.movie.id).then(() => bumpTranslations((n) => n + 1))
        }
      }
      for (const pick of meeting.episodes) {
        const series = pick.series
        if (series && needsTranslations(series, club) && series.translations.length === 0 && !cachedTranslations('series', series.id)) {
          fetchTranslations('series', series.id).then(() => bumpTranslations((n) => n + 1))
        }
      }
    }
  }, [meetings, club])

  /** Generates that month's poster grid as a 1080x1920 PNG (Instagram Stories' own aspect ratio) and either hands
   * it to the OS share sheet (phones -- lets the member pick Instagram, Messages, etc. directly) or falls back to
   * a plain download (desktop, or any browser without file-sharing support). There's no server involvement at all
   * -- the image is drawn entirely client-side from the same poster URLs already on screen. */
  const handleShare = async (month: string, cards: PosterCardInfo[]) => {
    setShareError(null)
    setSharingMonth(month)
    try {
      const posters = cards
        .filter((card): card is PosterCardInfo & { posterUrl: string } => Boolean(card.posterUrl))
        .map((card) => ({ url: card.posterUrl, emojis: card.emojis }))
      const label = MONTH_FORMATTER.format(new Date(`${month}-01T00:00:00`))
      const blob = await generateMonthShareImage(posters, label)
      const filename = `${club.name.replace(/[^a-z0-9]+/gi, '-')}-${month}.png`
      const file = new File([blob], filename, { type: 'image/png' })

      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${club.name} — ${label}` })
          return
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return
          // Sharing failed for some other reason (e.g. no share target picked up the file type) -- fall through
          // to a plain download instead of leaving the member with nothing.
        }
      }

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Something went wrong generating the image')
    } finally {
      setSharingMonth(null)
    }
  }

  const seasonNumbers = useSeasonNumbers(
    (meetings ?? []).flatMap((meeting) => meeting.episodes.map((pick) => pick.episode.seasonId)),
  )

  const meetingsForYear = meetings ?? []

  const months = groupByMonth(meetingsForYear)

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="h4" gutterBottom sx={{ mb: 0 }}>
          Calendar
        </Typography>
        <MediaTypeFilterButtons filters={mediaFilters} onChange={setMediaFilters} />
      </Stack>

      {shareError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setShareError(null)}>
          {shareError}
        </Alert>
      )}

      <AsyncState loading={loading || yearsLoading} error={error ?? yearsError}>
        {years.length === 0 ? (
          <Typography color="text.secondary">No meetings yet.</Typography>
        ) : (
          <>
            <Tabs value={effectiveYear} onChange={(_, year) => setSelectedYear(year)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 3 }}>
              {years.map((year) => (
                <Tab key={year} value={year} label={year} />
              ))}
            </Tabs>

            <Box ref={gridRef}>
              {months.map(({ month, meetings: monthMeetings }) => {
                const cards = monthMeetings.flatMap((meeting) =>
                  cardsFor(meeting, club, seasonNumbers, mediaFilters, scales ?? [], member?.id),
                )
                if (cards.length === 0) return null
                const columns = balancedColumns(cards.length, gridWidth, gridGap)
                // Rendered as one flex row per chunk (not one shared CSS grid) specifically so a short trailing
                // row -- the month's card count doesn't divide evenly by `columns` -- centers on its own instead
                // of sitting left-stuck in the same column tracks as the full rows above it. A full row's own
                // slack is tiny (it's sized to almost fill the container), so centering it too on desktop makes
                // no visible difference; only the short trailing row's centering actually matters there.
                const rows = columns ? chunkRows(cards, columns) : [cards]
                return (
                  <Box key={month} sx={{ mb: 4 }}>
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', justifyContent: 'center', mb: 2 }}>
                      <Typography variant="h6">
                        {MONTH_FORMATTER.format(new Date(`${month}-01T00:00:00`))}
                      </Typography>
                      <IconButton
                        size="small"
                        onClick={() => handleShare(month, cards)}
                        disabled={sharingMonth === month}
                        title="Share this month as an image"
                      >
                        {sharingMonth === month ? <CircularProgress size={16} /> : <IosShareIcon fontSize="small" />}
                      </IconButton>
                    </Stack>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: `${gridGap}px` }}>
                      {rows.map((row, index) => (
                        <Box
                          key={index}
                          sx={{ display: 'flex', flexWrap: 'wrap', gap: `${gridGap}px`, justifyContent: 'center' }}
                        >
                          {row.map((card) => (
                            <PosterCard key={card.key} card={card} />
                          ))}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          </>
        )}
      </AsyncState>
    </Box>
  )
}

function groupByMonth(meetings: MeetingWithPicks[]) {
  const order: string[] = []
  const byMonth = new Map<string, MeetingWithPicks[]>()
  for (const meeting of meetings) {
    const month = meeting.date.slice(0, 7)
    if (!byMonth.has(month)) {
      byMonth.set(month, [])
      order.push(month)
    }
    byMonth.get(month)!.push(meeting)
  }
  return order.map((month) => ({ month, meetings: byMonth.get(month)! }))
}

/** The viewer's own quality/sentiment emojis for one pick's reviews -- quality first, then sentiment, skipping
 * whichever of the two is unrated or whose rated option has no emoji configured. No fallback when both are
 * missing (same "never guess" posture as `resolveTitle`) -- an empty result means no badge gets drawn at all. */
function emojisFor(
  reviews: { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }[],
  scales: RatingScale[],
  memberId: string | undefined,
): string[] {
  if (!memberId) return []
  const review = reviews.find((r) => r.memberId === memberId)
  if (!review) return []
  const quality = scales.find((s) => s.type === 'QUALITY')
  const sentiment = scales.find((s) => s.type === 'SENTIMENT')
  const qualityEmoji = quality?.options.find((o) => o.id === review.qualityOptionId)?.emoji
  const sentimentEmoji = sentiment?.options.find((o) => o.id === review.sentimentOptionId)?.emoji
  return [qualityEmoji, sentimentEmoji].filter((emoji): emoji is string => Boolean(emoji))
}

function cardsFor(
  meeting: MeetingWithPicks,
  club: ClubOutletContext['club'],
  seasonNumbers: Map<string, { number: number; seasonDigits: number; episodeDigits: number }> | null,
  mediaFilters: MediaTypeFilters,
  scales: RatingScale[],
  memberId: string | undefined,
): PosterCardInfo[] {
  const movieCards = mediaFilters.showMovies
    ? meeting.movies.map((pick: MeetingMoviePick) => ({
        key: pick.movie.id,
        meetingId: meeting.id,
        date: meeting.date,
        title: resolveTitle({ ...pick.movie, translations: cachedTranslations('movie', pick.movie.id) ?? pick.movie.translations }, club),
        posterUrl: pick.movie.posterUrl,
        isEpisode: false,
        emojis: emojisFor(pick.reviews, scales, memberId),
      }))
    : []

  const episodeCards = mediaFilters.showEpisodes
    ? meeting.episodes.map((pick: MeetingEpisodePick) => {
        const seasonCode = seasonNumbers?.get(pick.episode.seasonId)
        const code = episodeCode(seasonCode?.number, pick.episode.number, seasonCode?.seasonDigits, seasonCode?.episodeDigits)
        const seriesTitle = pick.series
          ? resolveTitle({ ...pick.series, translations: cachedTranslations('series', pick.series.id) ?? pick.series.translations }, club)
          : null
        const codeAndName = `${code}${pick.episode.title ? ` - ${pick.episode.title}` : ''}`
        return {
          key: pick.episode.id,
          meetingId: meeting.id,
          date: meeting.date,
          title: seriesTitle ? `${seriesTitle} ${codeAndName}` : codeAndName,
          posterUrl: pick.series?.posterUrl ?? null,
          isEpisode: true,
          emojis: emojisFor(pick.reviews, scales, memberId),
        }
      })
    : []

  return [...movieCards, ...episodeCards]
}

function PosterCard({ card }: { card: PosterCardInfo }) {
  return (
    <Box
      component={RouterLink}
      to={`/meetings/${card.meetingId}`}
      sx={{
        width: 120,
        textDecoration: 'none',
        color: 'inherit',
        display: 'block',
        '&:hover': { opacity: 0.85 },
      }}
    >
      {card.posterUrl ? (
        <Box component="img" src={card.posterUrl} alt="" sx={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1 }} />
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
          {card.isEpisode ? <LiveTvIcon /> : <MovieIcon />}
        </Box>
      )}
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
        {card.date}
      </Typography>
      <Typography variant="body2" sx={{ lineHeight: 1.2 }}>
        {card.title}
      </Typography>
    </Box>
  )
}
