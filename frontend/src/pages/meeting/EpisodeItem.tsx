import DeleteIcon from '@mui/icons-material/Delete'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import RefreshIcon from '@mui/icons-material/Refresh'
import { Alert, Box, ButtonBase, Collapse, IconButton, Stack } from '@mui/material'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { episodesApi } from '../../api/series'
import type { ClubMember, MeetingEpisodePick, RatingScale } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { ReviewsList } from '../../components/ReviewsList'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate } from '../../utils/date'
import { formatDuration } from '../../utils/duration'
import { ratingLabel } from '../../utils/rating'
import { DirectorFact } from './DirectorFact'
import { Fact } from './Fact'
import { ImdbScore } from './ImdbScore'

/** `undefined` leaves a field alone, `null` clears it. */
export type RateEpisode = (
  episodeId: string,
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
) => void

interface EpisodeItemProps {
  pick: MeetingEpisodePick
  code: string
  meetingId: string
  members: ClubMember[]
  expanded: boolean
  onToggle: () => void
  scales: RatingScale[]
  onRate: RateEpisode
  onChange: () => void
}

/** Renders cells straight into `SeriesBlock`'s grid, so the ratings line up across episodes. Expanded, it shows the same
 * things as an expanded movie. */
export function EpisodeItem({
  pick,
  code,
  meetingId,
  members,
  expanded,
  onToggle,
  scales,
  onRate,
  onChange,
}: EpisodeItemProps) {
  const { episode, reviews } = pick
  const { member: viewer } = useAuth()
  const { dateStyle } = useDateDisplay()
  const [error, setError] = useState<string | null>(null)

  const myReview = reviews.find((r) => r.memberId === viewer?.id)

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
        onClick={onToggle}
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
          <Box key={m.memberId} sx={{ minWidth: 0, visibility: expanded ? 'hidden' : undefined }}>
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
      <IconButton size="small" onClick={onToggle} aria-label={`${expanded ? 'Hide' : 'Show'} details of ${code}`}>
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
          {viewer && (
            <Stack direction="row" spacing={0.5} sx={{ mb: 1 }}>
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
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Stack>
          )}
          <Stack spacing={1.25} sx={{ maxWidth: 500, pb: 2 }}>
            <Fact label="Aired">{episode.airDate && formatMeetingDate(episode.airDate, dateStyle)}</Fact>
            <Fact label="IMDb rating">
              {episode.imdbId && <ImdbScore imdbId={episode.imdbId} rating={ratingLabel(episode)} />}
            </Fact>
            <DirectorFact name={episode.director} imdbId={episode.directorImdbId} />
            <Fact label="Runtime">{episode.runtimeMinutes && formatDuration(episode.runtimeMinutes)}</Fact>
            <ReviewsList
              reviews={reviews}
              scales={scales}
              members={members}
              viewerMemberId={viewer?.id}
              onSaveQuality={saveQuality}
              onSaveSentiment={saveSentiment}
              onSaveComment={saveComment}
            />
          </Stack>
        </Collapse>
      </Box>
    </>
  )
}
