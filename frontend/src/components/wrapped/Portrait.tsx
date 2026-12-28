import { Avatar } from '@mui/material'
import { initials } from '../../utils/members'
import type { StoryPerson } from './story'
import { DISPLAY_FONT, u } from './units'

export function Portrait({ person, size, ring = true }: { person: StoryPerson; size: number; ring?: boolean }) {
  return (
    <Avatar
      src={person.photoUrl ?? undefined}
      alt={person.name}
      slotProps={{ img: { draggable: false } }}
      sx={{
        width: u(size),
        height: u(size),
        bgcolor: person.color,
        color: '#15111f',
        fontFamily: DISPLAY_FONT,
        fontSize: u(size * 0.38),
        flexShrink: 0,
        boxShadow: ring ? `0 0 0 ${u(1)} ${person.color}, 0 0 ${u(12)} ${person.color}88` : undefined,
      }}
    >
      {initials(person.name)}
    </Avatar>
  )
}
