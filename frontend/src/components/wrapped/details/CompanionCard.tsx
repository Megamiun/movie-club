import { Box } from '@mui/material'
import type { WrappedCompanion } from '../../../api/types'
import type { StoryPerson } from '../story'
import { BarList } from './BarList'
import { Face, Figure } from './parts'

/** How well two members' tastes match, and how each one's picks went down with the other. */
export function CompanionCard({
  me,
  them,
  companion,
}: {
  me: StoryPerson
  them: StoryPerson
  companion: WrappedCompanion
}) {
  const { ownPicksLiked, ownPicksRated, theirPicksLiked, theirPicksRated, closeness } = companion
  const row = (label: string, liked: number, rated: number, color: string) =>
    rated > 0 ? [{ label, value: `${liked} of ${rated}`, share: liked / rated, color }] : []
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Face person={them} size={44} />
        <Figure value={`${Math.round(closeness * 100)}%`}>in tune with {them.firstName}</Figure>
      </Box>
      <BarList
        rows={[
          ...row('Liked your picks', ownPicksLiked, ownPicksRated, them.color),
          ...row('You liked theirs', theirPicksLiked, theirPicksRated, me.color),
        ]}
      />
    </Box>
  )
}
