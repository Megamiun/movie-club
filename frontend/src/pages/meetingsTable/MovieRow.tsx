import { Link as RouterLink } from 'react-router-dom'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import { Box, Link, TableCell, TableRow, Typography } from '@mui/material'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { useForkRef } from '@mui/material/utils'
import { memo, useState } from 'react'
import { moviesApi } from '../../api/movies'
import { ApiError } from '../../api/client'
import type { MeetingMoviePick, RatingScale } from '../../api/types'
import { CountryFlags } from '../../components/CountryFlags'
import { ImdbLink } from '../../components/ImdbLink'
import { ImdbRatingLink } from '../../components/ImdbRatingLink'
import { InlineRatingEditor } from '../../components/InlineRatingEditor'
import { MemberBadge } from '../../components/MemberBadge'
import { TruncatedList } from '../../components/TruncatedList'
import { useAuth } from '../../auth/useAuth'
import { useTranslations } from '../../hooks/useTranslations'
import type { ClubOutletContext } from '../../layout/ClubOutletContext'
import { formatDuration } from '../../utils/duration'
import { visibleRatingMembers } from '../../utils/members'
import { ratingLabel } from '../../utils/rating'
import { needsTranslations, resolveTitle } from '../../utils/title'
import type { PickDragData } from './shared'
import type { MeetingDropData } from './shared'
import { meetingSeparator } from './shared'
import { DATE_TEXT_SX } from './shared'
import { currentWeekBg } from './shared'

export const MovieRow = memo(function MovieRow({
  pick,
  club,
  scales,
  myMemberId,
  meetingId,
  onRate,
  blockHeader,
  registerRow,
}: {
  pick: MeetingMoviePick
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  meetingId: string
  onRate: (
    meetingId: string,
    movieId: string,
    memberId: string,
    quality: string | null | undefined,
    sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => void
  blockHeader?: { date: string; isThisWeek: boolean; isHovered: boolean }
  registerRow?: (el: HTMLTableRowElement | null) => void
}) {
  const { movie } = pick
  const [error, setError] = useState<string | null>(null)
  const translations = useTranslations('movie', movie.id, movie.translations, needsTranslations(movie, club))
  const title = resolveTitle({ ...movie, translations }, club)
  const dragData: PickDragData = { kind: 'movie', fromMeetingId: meetingId, label: title }
  const { member: viewer } = useAuth()
  const {
    attributes,
    listeners,
    setNodeRef: setDraggableRef,
    isDragging,
  } = useDraggable({ id: movie.id, data: dragData, disabled: !viewer })
  const { setNodeRef: setDroppableRef } = useDroppable({
    id: `drop-${meetingId}-movie-${movie.id}`,
    data: { meetingId } satisfies MeetingDropData,
  })
  const rowRef = useForkRef(setDraggableRef, setDroppableRef, registerRow)
  // Computed once and shared by both handlers below instead of each re-scanning `pick.reviews`.
  const myReview = pick.reviews.find((r) => r.memberId === myMemberId)

  // Optimistic. [targetMemberId] is the column clicked, not always the viewer.
  const handleSaveQuality = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.qualityOptionId ?? null
    setError(null)
    onRate(meetingId, movie.id, targetMemberId, optionId, undefined)
    try {
      await moviesApi.rateQuality(movie.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, movie.id, targetMemberId, previous, undefined, { quality: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleSaveSentiment = async (targetMemberId: string, optionId: string | null) => {
    const previous = pick.reviews.find((r) => r.memberId === targetMemberId)?.sentimentOptionId ?? null
    setError(null)
    onRate(meetingId, movie.id, targetMemberId, undefined, optionId)
    try {
      await moviesApi.rateSentiment(movie.id, optionId, targetMemberId)
    } catch (err) {
      onRate(meetingId, movie.id, targetMemberId, undefined, previous, { sentiment: optionId })
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  // Not optimistic: the compact box has no comment display, so the next poll reconciles.
  // Quality and sentiment are passed back unchanged so the PUT doesn't clear them.
  const handleSaveComment = async (comment: string | null) => {
    if (!myMemberId) return
    await moviesApi.rate(
      movie.id,
      myReview?.qualityOptionId ?? undefined,
      myReview?.sentimentOptionId ?? undefined,
      comment ?? undefined,
    )
  }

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
        <MemberBadge member={club.members.find((m) => m.memberId === movie.chosenById)} />
      </TableCell>
      <TableCell>
        <Link
          component={RouterLink}
          to={`/meetings/${meetingId}`}
          underline="hover"
          color="inherit"
          onClick={(e) => e.stopPropagation()}
        >
          {title}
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
      <TableCell>{movie.year ?? '—'}</TableCell>
      <TableCell>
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
      </TableCell>
      <TableCell align="right">{movie.runtimeMinutes ? formatDuration(movie.runtimeMinutes) : '—'}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        <TruncatedList items={movie.genre ?? []} maxChars={20} />
      </TableCell>
      <TableCell>
        <CountryFlags codes={movie.originCountry} />
      </TableCell>
      <TableCell>
        <ImdbRatingLink rating={ratingLabel(movie)} imdbId={movie.imdbId} />
      </TableCell>
    </TableRow>
  )
})
