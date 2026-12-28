import { Box, ButtonBase } from '@mui/material'
import { Portrait } from './Portrait'
import type { StoryPerson } from './story'

/** Sits outside the stage, so sizes here come from its own small container rather than the stage's. */
export function MemberSwitcher({
  people,
  selectedId,
  onSelect,
}: {
  people: StoryPerson[]
  selectedId: string
  onSelect: (memberId: string) => void
}) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1.5 }}>
      {people.map((person) => {
        const selected = person.id === selectedId
        return (
          <ButtonBase
            key={person.id}
            onClick={() => onSelect(person.id)}
            aria-pressed={selected}
            sx={{
              gap: 1.5,
              p: 1,
              pl: 2.5,
              borderRadius: 99,
              fontSize: 15,
              fontWeight: 600,
              opacity: selected ? 1 : 0.6,
              bgcolor: selected ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
              '&:hover': { opacity: 1 },
            }}
          >
            {person.firstName}
            <Box
              sx={{ width: 44, height: 78, my: '-17px', display: 'grid', placeItems: 'center', containerType: 'size' }}
            >
              <Portrait person={person} size={100} ring={false} />
            </Box>
          </ButtonBase>
        )
      })}
    </Box>
  )
}
