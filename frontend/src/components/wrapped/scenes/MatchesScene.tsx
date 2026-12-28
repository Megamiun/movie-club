import { Box } from '@mui/material'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story, StoryPerson } from '../story'
import { u } from '../units'

const MAX_POSTERS = 6

export function MatchesScene({ story, other, kicker }: { story: Story; other?: StoryPerson; kicker: string }) {
  const ids = story.stats.perfectMatchIds
  const movies = ids.slice(0, MAX_POSTERS).map(story.movie)
  const columns = movies.length === 1 ? 1 : movies.length <= 4 ? 2 : 3
  const width = columns === 1 ? 52 : columns === 2 ? 29 : 25

  return (
    <>
      {other && (
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          {[story.me, other].map((person, index) => (
            <MotionBox
              key={person.id}
              initial={{ x: index === 0 ? '-75%' : '75%', opacity: 0.2 }}
              animate={{ x: index === 0 ? '-14%' : '14%', opacity: 0.4 }}
              transition={{ duration: 2.2, ease: 'easeInOut' }}
              sx={{
                gridArea: '1 / 1',
                width: u(92),
                height: u(92),
                borderRadius: '50%',
                bgcolor: person.color,
                mixBlendMode: 'screen',
              }}
            />
          ))}
        </Box>
      )}
      <SceneFrame kicker={kicker} headline={ids.length === 1 ? 'One perfect match' : `${ids.length} perfect matches`}>
        <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, auto)`, gap: u(4) }}>
          {movies.map((movie, index) => (
            <MotionBox
              key={movie.id}
              initial={{ scale: 0, rotate: -12 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 1.2 + index * 0.25, type: 'spring', stiffness: 150, damping: 13 }}
            >
              <Poster movie={movie} width={width} />
            </MotionBox>
          ))}
        </Box>
        <Reveal delay={2.6} sx={{ fontSize: u(4.6), fontWeight: 600, textWrap: 'balance' }}>
          Top marks for quality and for feeling, from everyone
        </Reveal>
      </SceneFrame>
    </>
  )
}
