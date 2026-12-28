import { episodeCode } from '../../utils/episode'
import { Link as RouterLink } from 'react-router-dom'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import { Box, Link, TableCell, TableRow, Tooltip, Typography } from '@mui/material'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { useForkRef } from '@mui/material/utils'
import { memo, useState } from 'react'
import { episodesApi } from '../../api/series'
import { ApiError } from '../../api/client'
import type { MeetingEpisodePick, RatingScale } from '../../api/types'
import { CountryFlags } from '../../components/CountryFlags'
import { ImdbLink } from '../../components/ImdbLink'
import { ImdbRatingLink } from '../../components/ImdbRatingLink'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { MemberBadge } from '../../components/MemberBadge'
import { TruncatedList } from '../../components/TruncatedList'
import { useAuth } from '../../auth/useAuth'
import { type SeasonCodeInfo } from '../../hooks/useSeasonNumbers'
import type { ClubOutletContext } from '../../layout/ClubOutletContext'
import { formatDuration } from '../../utils/duration'
import { visibleRatingMembers } from '../../utils/members'
import { ratingLabel } from '../../utils/rating'
import type { PickDragData } from './shared'
import type { MeetingDropData } from './shared'
import { meetingSeparator } from './shared'
import { DATE_TEXT_SX } from './shared'
import { currentWeekBg } from './shared'

export const EpisodeRow = memo(function EpisodeRow({
  pick,
  club,
  scales,
  myMemberId,
  meetingId,
  seasonCode,
  onRate,
  blockHeader,
  registerRow,
}: {
  pick: MeetingEpisodePick
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  meetingId: string
  seasonCode: SeasonCodeInfo | undefined
  onRate: (
    meetingId: string,
    episodeId: string,
    memberId: string,
    quality: string | null | undefined,
    sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => void
  blockHeader?: { date: string; isThisWeek: boolean; isHovered: boolean }
  registerRow?: (el: HTMLTableRowElement | null) => void
}) {
  const { episode, series } = pick
  const [error, setError] = useState<string | null>(null)
  const label = `${episodeCode(seasonCode?.number, episode.number, seasonCode?.seasonDigits, seasonCode?.episodeDigits)}${episode.title ? ` - ${episode.title}` : ''}`
  const dragData: PickDragData = { kind: 'episode', fromMeetingId: meetingId, label }
  const { member: viewer } = useAuth()
  const {
    attributes,
    listeners,
    setNodeRef: setDraggableRef,
    isDragging,
  } = useDraggable({ id: episode.id, data: dragData, disabled: !viewer })
  const { setNodeRef: setDroppableRef } = useDroppable({
    id: `drop-${meetingId}-episode-${episode.id}`,
    data: { meetingId } satisfies MeetingDropData,
  })
  const rowRef = useForkRef(setDraggableRef, setDroppableRef, registerRow)
  // Shared by both handlers below.
  const myReview = pick.reviews.find((r) => r.memberId === myMemberId)

  // Optimistic, same as `MovieRow`.
  const handleSaveQuality = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.qualityOptionId ?? null
    setError(null)
    onRate(meetingId, episode.id, targetMemberId, optionId, undefined)
    try {
      await episodesApi.rateQuality(episode.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, episode.id, targetMemberId, previous, undefined, { quality: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveSentiment = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.sentimentOptionId ?? null
    setError(null)
    onRate(meetingId, episode.id, targetMemberId, undefined, optionId)
    try {
      await episodesApi.rateSentiment(episode.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, episode.id, targetMemberId, undefined, previous, { sentiment: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Same as `MovieRow.handleSaveComment`.
  const handleSaveComment = async (comment: string | null) => {
    if (!myMemberId) return
    await episodesApi.rate(
      episode.id,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
  }

  const rating = ratingLabel(episode)
  const displayYear = episode.airDate ? episode.airDate.slice(0, 4) : (series?.year ?? null)

  return (
    <TableRow
      ref={rowRef}
      sx={{
        opacity: isDragging ? 0.4 : 1,
        ...(blockHeader && {
          '& td': { borderTop: meetingSeparator },
          bgcolor: currentWeekBg(blockHeader.isThisWeek, blockHeader.isHovered),
        }),
      }}
    >
      <TableCell sx={{ p: 0 }}>
        <Box
          {...attributes}
          {...listeners}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'grab',
            touchAction: 'none',
            color: 'text.disabled',
          }}
          title="Drag to move"
        >
          <DragIndicatorIcon fontSize="small" />
        </Box>
      </TableCell>
      <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
        {blockHeader && (
          <Link
            component={RouterLink}
            to={`/meetings/${meetingId}`}
            underline="hover"
            color="inherit"
            onClick={(e) => e.stopPropagation()}
            sx={DATE_TEXT_SX}
          >
            {blockHeader.date}
          </Link>
        )}
      </TableCell>
      <TableCell>
        {series ? <MemberBadge member={club.members.find((m) => m.memberId === series.chosenById)} /> : '—'}
      </TableCell>
      <TableCell>
        <Link
          component={RouterLink}
          to={`/meetings/${meetingId}`}
          underline="hover"
          color="inherit"
          onClick={(e) => e.stopPropagation()}
        >
          {label}
        </Link>
        {error && (
          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
            {error}
          </Typography>
        )}
      </TableCell>
      {visibleRatingMembers(club.members, viewer !== null).map((clubMember) => {
        const review = pick.reviews.find((r) => r.memberId === clubMember.memberId)
        return (
          <TableCell key={clubMember.memberId} align="center">
            <InlineRatingEditor
              scales={scales}
              memberName={clubMember.name}
              memberColor={clubMember.color}
              qualityOptionId={review?.qualityOptionId ?? null}
              sentimentOptionId={review?.sentimentOptionId ?? null}
              editable={Boolean(myMemberId)}
              commentEditable={clubMember.memberId === myMemberId}
              onSaveQuality={(optionId) => handleSaveQuality(clubMember.memberId, optionId)}
              onSaveSentiment={(optionId) => handleSaveSentiment(clubMember.memberId, optionId)}
              initialComment={review?.comment}
              onSaveComment={handleSaveComment}
            />
          </TableCell>
        )
      })}
      <TableCell>
        {episode.airDate ? (
          <Tooltip title={episode.airDate}>
            <span>{displayYear}</span>
          </Tooltip>
        ) : (
          (displayYear ?? '—')
        )}
      </TableCell>
      <TableCell>
        {episode.director && episode.directorImdbId ? (
          <ImdbLink imdbId={episode.directorImdbId} kind="name" variant="text">
            {episode.director}
          </ImdbLink>
        ) : (
          (episode.director ?? series?.creator ?? '—')
        )}
      </TableCell>
      <TableCell align="right">{episode.runtimeMinutes ? formatDuration(episode.runtimeMinutes) : '—'}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        <TruncatedList items={series?.genre ?? []} maxChars={20} />
      </TableCell>
      <TableCell>
        <CountryFlags codes={series?.originCountry} />
      </TableCell>
      <TableCell>
        <ImdbRatingLink rating={rating} imdbId={episode.imdbId} />
      </TableCell>
    </TableRow>
  )
})
