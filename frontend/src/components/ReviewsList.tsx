import { Box, Stack, Typography } from '@mui/material'
import type { ClubMember, RatingScale } from '../api/types'
import { InlineRatingEditor } from './InlineRatingEditor'
import { MemberBadge } from './MemberBadge'

interface ReviewLike {
  memberId: string
  qualityOptionId: string | null
  sentimentOptionId: string | null
  comment: string | null
}

/** One row per club member, always, reserving the same space whether or not that member has rated yet. Any
 * logged-in viewer may edit any row's quality/sentiment; only [viewerMemberId]'s own row gets the comment editor. */
export function ReviewsList({
  reviews,
  scales,
  members,
  viewerMemberId,
  onSaveQuality,
  onSaveSentiment,
  onSaveComment,
}: {
  reviews: ReviewLike[]
  scales: RatingScale[]
  members: ClubMember[]
  viewerMemberId: string | undefined
  onSaveQuality: (memberId: string, optionId: string | null) => void
  onSaveSentiment: (memberId: string, optionId: string | null) => void
  onSaveComment: (comment: string | null) => void | Promise<void>
}) {
  return (
    <Stack spacing={1}>
      {members.map((m) => {
        const r = reviews.find((review) => review.memberId === m.memberId)
        const isViewer = m.memberId === viewerMemberId
        return (
          <Stack key={m.memberId} direction="row" spacing={1.5} sx={{ mb: r?.comment ? 1 : 0 }}>
            <MemberBadge member={m} size={28} />
            <Box sx={{ borderLeft: '3px solid', borderColor: 'divider', pl: 1.5, flexGrow: 1, minWidth: 0 }}>
              <Box sx={{ mb: r?.comment ? 0.5 : 0 }}>
                <InlineRatingEditor
                  scales={scales}
                  memberName={m.name}
                  memberColor={m.color}
                  qualityOptionId={r?.qualityOptionId ?? null}
                  sentimentOptionId={r?.sentimentOptionId ?? null}
                  editable={Boolean(viewerMemberId)}
                  commentEditable={isViewer}
                  onSaveQuality={(optionId) => onSaveQuality(m.memberId, optionId)}
                  onSaveSentiment={(optionId) => onSaveSentiment(m.memberId, optionId)}
                  initialComment={r?.comment}
                  onSaveComment={onSaveComment}
                  align="left"
                />
              </Box>
              {r?.comment && (
                <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>
                  {r.comment}
                </Typography>
              )}
            </Box>
          </Stack>
        )
      })}
    </Stack>
  )
}
