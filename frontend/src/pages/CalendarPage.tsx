import EmojiEmotionsIcon from '@mui/icons-material/EmojiEmotions'
import IosShareIcon from '@mui/icons-material/IosShare'
import LiveTvIcon from '@mui/icons-material/LiveTv'
import MovieIcon from '@mui/icons-material/Movie'
import { Alert, Box, CircularProgress, IconButton, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import { meetingsApi } from '../api/meetings'
import type { ClubMember, MeetingEpisodePick, MeetingMoviePick, MeetingWithPicks, RatingScale } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { AsyncState } from '../components/AsyncState'
import { CountryFlags } from '../components/CountryFlags'
import { MediaTypeFilterButtons, type MediaTypeFilters } from '../components/MediaTypeFilterButtons'
import { useAsync } from '../hooks/useAsync'
import { useContainerWidth } from '../hooks/useContainerWidth'
import { useMeetingYears } from '../hooks/useMeetingYears'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { useDateDisplay } from '../settings/useDateDisplay'
import { formatMeetingDate } from '../utils/date'
import { groupMeetingsByMonth } from '../utils/meetings'
import { visibleRatingMembers } from '../utils/members'
import { generateMonthShareImage } from '../utils/monthShareImage'
import { balancedColumns, chunkRows } from '../utils/posterGrid'

const MONTH_FORMATTER = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })

const POSTER_GRID_ROW_GAP = 24
const POSTER_GRID_COLUMN_GAP = 32

const CALENDAR_MEDIA_FILTERS_KEY = 'movieclub.calendarMediaFilters'
const CALENDAR_SHOW_RATINGS_KEY = 'movieclub.calendarShowRatings'

function loadCalendarShowRatings(): boolean {
  return localStorage.getItem(CALENDAR_SHOW_RATINGS_KEY) !== 'false'
}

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
  posterUrl: string | null
  countries: string[] | null
  isEpisode: boolean
  /** The viewer's own quality/sentiment emoji for this pick, used by the share image. */
  emojis: string[]
  /** Every visible member's rating for this pick, one emoji each. */
  ratings: RatingBadge[]
}

interface RatingBadge {
  /** The rating option's id, so two options sharing an emoji still get their own badge. */
  key: string
  scale: RatingScale['type']
  emoji: string
  label: string
  names: string[]
  count: number
}

/** A visual, poster-first alternative to the Meetings table, grouped by calendar month. Episode cards fall back
 * to their parent series' poster, since an episode has none of its own. */
export function CalendarPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const { member } = useAuth()
  const {
    years,
    effectiveYear,
    setSelectedYear,
    loading: yearsLoading,
    error: yearsError,
    silentReload: silentReloadYears,
  } = useMeetingYears(club.id)
  const {
    data: meetings,
    loading,
    error,
    silentReload,
  } = useAsync((signal) => meetingsApi.list(club.id, effectiveYear, signal), [club.id, effectiveYear])
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => clubsApi.getRatingScales(club.id),
    [club.id],
  )
  const switchingYear = loading && meetings !== null
  useSmartPolling(() => {
    silentReload()
    silentReloadScales()
    silentReloadYears()
  }, 5_000)
  const [mediaFilters, setMediaFilters] = useState(loadCalendarMediaFilters)
  const [showRatings, setShowRatings] = useState(loadCalendarShowRatings)
  const [sharingMonth, setSharingMonth] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [gridRef, gridWidth] = useContainerWidth<HTMLDivElement>()

  useEffect(() => {
    localStorage.setItem(CALENDAR_MEDIA_FILTERS_KEY, JSON.stringify(mediaFilters))
  }, [mediaFilters])

  useEffect(() => {
    localStorage.setItem(CALENDAR_SHOW_RATINGS_KEY, String(showRatings))
  }, [showRatings])

  /** Renders that month's poster grid as a 1080x1920 PNG client-side, then hands it to the OS share sheet (phones)
   * or falls back to a plain download. */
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
          // Fall through to a plain download instead of leaving the member with nothing.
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

  const meetingsForYear = meetings ?? []

  const months = groupMeetingsByMonth(meetingsForYear)

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="h4" gutterBottom sx={{ mb: 0 }}>
          Calendar
        </Typography>
        <MediaTypeFilterButtons filters={mediaFilters} onChange={setMediaFilters} />
        <IconButton
          size="small"
          color={showRatings ? 'primary' : 'default'}
          onClick={() => setShowRatings((shown) => !shown)}
          title={showRatings ? 'Hide rating emojis' : 'Show rating emojis'}
        >
          <EmojiEmotionsIcon fontSize="small" />
        </IconButton>
      </Stack>

      {shareError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setShareError(null)}>
          {shareError}
        </Alert>
      )}

      {years.length > 0 && (
        <Tabs
          value={effectiveYear}
          onChange={(_, year) => setSelectedYear(year)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ mb: 3, position: 'sticky', top: 48, zIndex: 1, bgcolor: 'background.default' }}
        >
          {years.map((year) => (
            <Tab key={year} value={year} label={year} />
          ))}
        </Tabs>
      )}

      <AsyncState loading={(loading && meetings === null) || yearsLoading} error={error ?? yearsError}>
        {years.length === 0 ? (
          <Typography color="text.secondary">No meetings yet.</Typography>
        ) : (
          <>
            <Box ref={gridRef} sx={{ opacity: switchingYear ? 0.4 : 1, transition: 'opacity 0.15s' }}>
              {months.map(({ month, meetings: monthMeetings }) => {
                const cards = monthMeetings.flatMap((meeting) =>
                  cardsFor(
                    meeting,
                    mediaFilters,
                    scales ?? [],
                    visibleRatingMembers(club.members, member !== null),
                    member?.id,
                  ),
                )
                if (cards.length === 0) return null
                const columns = balancedColumns(cards.length, gridWidth, POSTER_GRID_COLUMN_GAP)
                // One flex row per chunk, not a shared CSS grid, so a short trailing row centers on its own
                // instead of sitting left-stuck in the full rows' column tracks.
                const rows = columns ? chunkRows(cards, columns) : [cards]
                return (
                  <Box key={month} sx={{ mb: 4 }}>
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', justifyContent: 'center', mb: 2 }}>
                      <Typography variant="h6">{MONTH_FORMATTER.format(new Date(`${month}-01T00:00:00`))}</Typography>
                      <IconButton
                        size="small"
                        onClick={() => handleShare(month, cards)}
                        disabled={sharingMonth === month}
                        title="Share this month as an image"
                      >
                        {sharingMonth === month ? <CircularProgress size={16} /> : <IosShareIcon fontSize="small" />}
                      </IconButton>
                    </Stack>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: `${POSTER_GRID_ROW_GAP}px` }}>
                      {rows.map((row, index) => (
                        <Box
                          key={index}
                          sx={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            columnGap: `${POSTER_GRID_COLUMN_GAP}px`,
                            rowGap: `${POSTER_GRID_ROW_GAP}px`,
                            justifyContent: 'center',
                          }}
                        >
                          {row.map((card) => (
                            <PosterCard key={card.key} card={card} showRatings={showRatings} />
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

/** The viewer's own quality/sentiment emojis for one pick's reviews, quality first -- empty if unrated or the
 * rated option has no emoji configured. */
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

/** One badge per rating option with an emoji that at least one visible member gave this pick: quality options first,
 * then sentiment, each counting its members. */
function ratingsFor(
  reviews: { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }[],
  scales: RatingScale[],
  members: ClubMember[],
): RatingBadge[] {
  return (['QUALITY', 'SENTIMENT'] as const).flatMap((type) => {
    const scale = scales.find((s) => s.type === type)
    return [...(scale?.options ?? [])]
      .sort((a, b) => a.position - b.position)
      .flatMap((option) => {
        if (!option.emoji) return []
        const names = members.flatMap((clubMember) => {
          const review = reviews.find((r) => r.memberId === clubMember.memberId)
          const optionId = type === 'QUALITY' ? review?.qualityOptionId : review?.sentimentOptionId
          return optionId === option.id ? [clubMember.name] : []
        })
        if (names.length === 0) return []
        return [{ key: option.id, scale: type, emoji: option.emoji, label: option.label, names, count: names.length }]
      })
  })
}

function cardsFor(
  meeting: MeetingWithPicks,
  mediaFilters: MediaTypeFilters,
  scales: RatingScale[],
  visibleMembers: ClubMember[],
  memberId: string | undefined,
): PosterCardInfo[] {
  const movieCards = mediaFilters.showMovies
    ? meeting.movies.map((pick: MeetingMoviePick) => ({
        key: pick.movie.id,
        meetingId: meeting.id,
        date: meeting.date,
        posterUrl: pick.movie.posterUrl,
        countries: pick.movie.originCountry,
        isEpisode: false,
        emojis: emojisFor(pick.reviews, scales, memberId),
        ratings: ratingsFor(pick.reviews, scales, visibleMembers),
      }))
    : []

  const episodeCards = mediaFilters.showEpisodes
    ? meeting.episodes.map((pick: MeetingEpisodePick) => {
        return {
          key: pick.episode.id,
          meetingId: meeting.id,
          date: meeting.date,
          posterUrl: pick.series?.posterUrl ?? null,
          countries: pick.series?.originCountry ?? null,
          isEpisode: true,
          emojis: emojisFor(pick.reviews, scales, memberId),
          ratings: ratingsFor(pick.reviews, scales, visibleMembers),
        }
      })
    : []

  return [...movieCards, ...episodeCards]
}

const POSTER_WIDTH = 120
const POSTER_HEIGHT = 180
const BADGE_SIZE = 24
const BADGE_SPACING = 28.8
const COUNTER_SIZE = 14

const badgeSx = {
  position: 'absolute',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '50%',
  bgcolor: 'rgba(10, 10, 10, 0.85)',
  lineHeight: 1,
} as const

/** `centerY` is the badge's vertical centre on the poster's right edge. */
function renderRatingBadge(rating: RatingBadge, centerY: number) {
  return (
    <Tooltip
      key={rating.key}
      title={
        <>
          <Box sx={{ fontWeight: 600 }}>{rating.label}</Box>
          {rating.names.map((name) => (
            <Box key={name}>{name}</Box>
          ))}
        </>
      }
    >
      <Box
        onClick={(e) => e.preventDefault()}
        sx={{
          ...badgeSx,
          width: BADGE_SIZE,
          height: BADGE_SIZE,
          left: POSTER_WIDTH - BADGE_SIZE / 2,
          top: centerY - BADGE_SIZE / 2,
          fontSize: 12.6,
        }}
      >
        {rating.emoji}
        <Box
          sx={{
            ...badgeSx,
            width: COUNTER_SIZE,
            height: COUNTER_SIZE,
            left: BADGE_SIZE - COUNTER_SIZE / 2,
            top: -COUNTER_SIZE / 2 - 2,
            fontSize: 10,
            color: 'common.white',
          }}
        >
          {rating.count}
        </Box>
      </Box>
    </Tooltip>
  )
}

function PosterCard({ card, showRatings }: { card: PosterCardInfo; showRatings: boolean }) {
  const { dateStyle } = useDateDisplay()
  const qualityRatings = showRatings ? card.ratings.filter((rating) => rating.scale === 'QUALITY') : []
  const sentimentRatings = showRatings ? card.ratings.filter((rating) => rating.scale === 'SENTIMENT') : []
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
      <Box sx={{ position: 'relative' }}>
        {card.posterUrl ? (
          <Box
            component="img"
            src={card.posterUrl}
            alt=""
            sx={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: 1, display: 'block' }}
          />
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
        {qualityRatings.map((rating, index) => renderRatingBadge(rating, BADGE_SPACING / 2 + index * BADGE_SPACING))}
        {[...sentimentRatings]
          .reverse()
          .map((rating, index) => renderRatingBadge(rating, POSTER_HEIGHT - BADGE_SPACING / 2 - index * BADGE_SPACING))}
      </Box>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ minWidth: 0 }}>
          {formatMeetingDate(card.date, dateStyle)}
        </Typography>
        {card.countries && card.countries.length > 0 && (
          <Box sx={{ flexShrink: 0, fontSize: '0.875rem', lineHeight: 1.2 }}>
            <CountryFlags codes={card.countries?.slice(0, 1) ?? null} />
          </Box>
        )}
      </Stack>
    </Box>
  )
}
