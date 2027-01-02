import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import PlaylistRemoveIcon from '@mui/icons-material/PlaylistRemove'
import RefreshIcon from '@mui/icons-material/Refresh'
import { Alert, Box, ButtonBase, Collapse, IconButton, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { episodesApi } from '../../api/series'
import type { ClubMember, MeetingEpisodePick, RatingScale, Series, Translation } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { CountryFlags } from '../../components/CountryFlags'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { MemberBadge } from '../../components/MemberBadge'
import type { SeasonCodeInfo } from '../../hooks/useSeasonNumbers'
import { useTranslations } from '../../hooks/useTranslations'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'
import { formatDuration } from '../../utils/duration'
import { episodeCode } from '../../utils/episode'
import { visibleRatingMembers } from '../../utils/members'
import { ratingLabel } from '../../utils/rating'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../../utils/title'
import { ImdbScore } from './ImdbScore'

const POSTER_WIDTH = 64
const NO_TRANSLATIONS: Translation[] = []

/** `undefined` leaves a field alone, `null` clears it. */
export type RateEpisode = (
  episodeId: string,
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
) => void

function useSeriesTitle(series: Series | null, languagePrefs: LanguagePreferences): string {
  const translations = useTranslations(
    'series',
    series?.globalSeriesId ?? '',
    series?.translations ?? NO_TRANSLATIONS,
    series !== null && needsTranslations(series, languagePrefs),
  )
  return series ? resolveTitle({ ...series, translations }, languagePrefs) : 'Series'
}

function summaryOf(picks: MeetingEpisodePick[], seasonNumbers: Map<string, SeasonCodeInfo> | null): string {
  const seasons = [...new Set(picks.map((pick) => seasonNumbers?.get(pick.episode.seasonId)?.number))]
  const count = picks.length === 1 ? '1 episode' : `${picks.length} episodes`
  if (seasons.includes(undefined)) return count
  return `${seasons.length === 1 ? 'Season' : 'Seasons'} ${seasons.join(', ')} · ${count}`
}

interface SeriesBlockProps {
  picks: MeetingEpisodePick[]
  meetingId: string
  members: ClubMember[]
  scales: RatingScale[]
  languagePrefs: LanguagePreferences
  seasonNumbers: Map<string, SeasonCodeInfo> | null
  onRate: RateEpisode
  onChange: () => void
}

/** One series' episodes in a meeting: a header like a movie's, then a line per episode with everyone's ratings. */
export function SeriesBlock({
  picks,
  meetingId,
  members,
  scales,
  languagePrefs,
  seasonNumbers,
  onRate,
  onChange,
}: SeriesBlockProps) {
  const { member: viewer } = useAuth()
  const { series } = picks[0]
  const title = useSeriesTitle(series, languagePrefs)
  const ratingMembers = visibleRatingMembers(members, viewer !== null)
  const severalSeasons = new Set(picks.map((pick) => pick.episode.seasonId)).size > 1
  const ratingColumn = `fit-content(${Math.min(28, 60 / Math.max(1, ratingMembers.length))}%)`

  return (
    <Box sx={{ maxWidth: 800 }}>
      <Stack direction="row" spacing={2}>
        <Box
          component={series?.posterUrl ? 'img' : 'div'}
          src={series?.posterUrl ?? undefined}
          alt={series?.posterUrl ? '' : undefined}
          sx={{
            width: POSTER_WIDTH,
            aspectRatio: '2 / 3',
            objectFit: 'cover',
            borderRadius: 1,
            bgcolor: 'action.hover',
            flexShrink: 0,
          }}
        />
        <Stack spacing={0.5} sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            {series && <MemberBadge member={members.find((m) => m.memberId === series.chosenById)} />}
            <Typography sx={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</Typography>
            <CountryFlags codes={series?.originCountry ?? null} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {summaryOf(picks, seasonNumbers)}
            {series && (
              <>
                {' · '}
                <ImdbScore imdbId={series.imdbId} rating={ratingLabel(series)} />
              </>
            )}
          </Typography>
        </Stack>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: ['minmax(0, 1fr)', ...ratingMembers.map(() => ratingColumn), '28px'].join(' '),
          columnGap: 1,
          alignItems: 'center',
          mt: 1,
        }}
      >
        <span />
        {ratingMembers.map((m) => (
          <Box key={m.memberId} sx={{ justifySelf: 'center' }}>
            <MemberBadge member={m} />
          </Box>
        ))}
        <span />
        {picks.map((pick) => {
          const season = seasonNumbers?.get(pick.episode.seasonId)
          return (
            <EpisodeItem
              key={pick.episode.id}
              pick={pick}
              code={episodeCode(
                severalSeasons ? season?.number : undefined,
                pick.episode.number,
                season?.seasonDigits,
                season?.episodeDigits,
              )}
              meetingId={meetingId}
              members={ratingMembers}
              scales={scales}
              onRate={onRate}
              onChange={onChange}
            />
          )
        })}
      </Box>
    </Box>
  )
}

interface EpisodeItemProps {
  pick: MeetingEpisodePick
  code: string
  meetingId: string
  members: ClubMember[]
  scales: RatingScale[]
  onRate: RateEpisode
  onChange: () => void
}

/** Renders cells straight into `SeriesBlock`'s grid, so the ratings line up across episodes. */
function EpisodeItem({ pick, code, meetingId, members, scales, onRate, onChange }: EpisodeItemProps) {
  const { episode, reviews } = pick
  const { member: viewer } = useAuth()
  const { dateStyle } = useDateDisplay()
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const myReview = reviews.find((r) => r.memberId === viewer?.id)
  const comments = reviews.filter((r) => r.comment && members.some((m) => m.memberId === r.memberId))
  const facts = [
    episode.director && `Directed by ${episode.director}`,
    episode.runtimeMinutes && formatDuration(episode.runtimeMinutes),
    episode.airDate && `Aired ${formatMeetingDate(episode.airDate, dateStyle)}`,
  ].filter(Boolean)
  const toggle = () => setExpanded((prev) => !prev)

  const run = async (action: () => Promise<unknown>) => {
    setError(null)
    try {
      await action()
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const saveQuality = async (memberId: string, optionId: string | null) => {
    const previous = reviews.find((r) => r.memberId === memberId)?.qualityOptionId ?? null
    setError(null)
    onRate(episode.id, memberId, optionId, undefined)
    try {
      await episodesApi.rateQuality(episode.id, optionId, memberId)
    } catch (err) {
      onRate(episode.id, memberId, previous, undefined, { quality: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const saveSentiment = async (memberId: string, optionId: string | null) => {
    const previous = reviews.find((r) => r.memberId === memberId)?.sentimentOptionId ?? null
    setError(null)
    onRate(episode.id, memberId, undefined, optionId)
    try {
      await episodesApi.rateSentiment(episode.id, optionId, memberId)
    } catch (err) {
      onRate(episode.id, memberId, undefined, previous, { sentiment: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // There's no comment-only endpoint, so the current ratings go along unchanged.
  const saveComment = (comment: string | null) =>
    run(() =>
      episodesApi.rate(
        episode.id,
        myReview?.qualityOptionId ?? undefined,
        myReview?.sentimentOptionId ?? undefined,
        comment ?? undefined,
      ),
    )

  return (
    <>
      <ButtonBase
        onClick={toggle}
        aria-expanded={expanded}
        sx={{
          gridColumn: 1,
          justifyContent: 'flex-start',
          textAlign: 'left',
          minHeight: 40,
          py: 0.75,
          borderRadius: 1,
          typography: 'body2',
        }}
      >
        <Box component="span" sx={{ display: 'flex', alignItems: 'baseline', gap: 1.25, minWidth: 0 }}>
          <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {code}
          </Box>
          <Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {episode.title}
          </Box>
        </Box>
      </ButtonBase>
      {members.map((m) => {
        const review = reviews.find((r) => r.memberId === m.memberId)
        return (
          <Box key={m.memberId} sx={{ minWidth: 0 }}>
            <InlineRatingEditor
              scales={scales}
              memberName={m.name}
              memberColor={m.color}
              qualityOptionId={review?.qualityOptionId ?? null}
              sentimentOptionId={review?.sentimentOptionId ?? null}
              editable={viewer !== null}
              commentEditable={m.memberId === viewer?.id}
              onSaveQuality={(optionId) => saveQuality(m.memberId, optionId)}
              onSaveSentiment={(optionId) => saveSentiment(m.memberId, optionId)}
              initialComment={review?.comment}
              onSaveComment={saveComment}
            />
          </Box>
        )
      })}
      <IconButton size="small" onClick={toggle} aria-label={`${expanded ? 'Hide' : 'Show'} details of ${code}`}>
        <ExpandMoreIcon
          fontSize="small"
          sx={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }}
        />
      </IconButton>

      <Box sx={{ gridColumn: '1 / -1' }}>
        {error && (
          <Alert severity="error" sx={{ mb: 1 }}>
            {error}
          </Alert>
        )}
        <Collapse in={expanded} unmountOnExit>
          <Stack spacing={1} sx={{ pb: 2, typography: 'body2', color: 'text.secondary' }}>
            {facts.length > 0 && <span>{facts.join(' · ')}</span>}
            {episode.overview && <span>{episode.overview}</span>}
            {comments.map((review) => (
              <Stack key={review.memberId} direction="row" spacing={1}>
                <MemberBadge member={members.find((m) => m.memberId === review.memberId)} />
                <Box component="span" sx={{ whiteSpace: 'pre-line', color: 'text.primary' }}>
                  {review.comment}
                </Box>
              </Stack>
            ))}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              {episode.imdbId && <ImdbScore imdbId={episode.imdbId} rating={ratingLabel(episode)} />}
              {viewer && (
                <>
                  <IconButton
                    size="small"
                    onClick={() => run(() => episodesApi.refreshMetadata(episode.id))}
                    title="Refresh metadata"
                  >
                    <RefreshIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => run(() => episodesApi.unassignFromMeeting(episode.id, meetingId))}
                    title="Remove from this meeting"
                  >
                    <PlaylistRemoveIcon fontSize="small" />
                  </IconButton>
                </>
              )}
            </Stack>
          </Stack>
        </Collapse>
      </Box>
    </>
  )
}
