import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

const MAX_CARDS = 5

type Director = NonNullable<WrappedStats['director']>

export function DirectorScene({ story, director }: { story: Story; director: Director }) {
  const movies = director.movieIds.map(story.movie)
  // The favourite is drawn last, in the middle of the fan and on top.
  const cards = movies.slice(0, MAX_CARDS)
  const slots = [0, -1, 1, -2, 2].slice(0, cards.length)

  return (
    <SceneFrame kicker="One name kept coming back" headline={director.name}>
      <Box sx={{ position: 'relative', width: u(44), height: u(72) }}>
        {cards.map((movie, index) => {
          const slot = slots[index]
          return (
            <MotionBox
              key={movie.id}
              initial={{ rotate: 0, x: '0%', y: '60%', opacity: 0 }}
              animate={{ rotate: slot * 11, x: `${slot * 30}%`, y: `${Math.abs(slot) * 6}%`, opacity: 1 }}
              transition={{ delay: 0.9 + Math.abs(slot) * 0.15, type: 'spring', stiffness: 90, damping: 13 }}
              style={{ zIndex: 5 - Math.abs(slot) }}
              sx={{ position: 'absolute', inset: 0, transformOrigin: '50% 120%' }}
            >
              <Poster movie={movie} width={44} />
            </MotionBox>
          )
        })}
      </Box>
      <Box>
        <Reveal delay={2} sx={{ fontSize: u(6), fontWeight: 700, color: story.me.color }}>
          {movies.length} films
        </Reveal>
        <Reveal delay={2.4} sx={{ mt: u(1), fontSize: u(4.6) }}>
          The one you rated highest
          <br />
          <strong>{movies[0].title}</strong>
        </Reveal>
      </Box>
    </SceneFrame>
  )
}
