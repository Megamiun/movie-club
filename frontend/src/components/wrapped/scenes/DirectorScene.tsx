import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { directorSpread, type Spread } from '../directorSpread'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

type Director = NonNullable<WrappedStats['director']>

const DECK_DELAY = 0.7
/** Seconds the closed deck takes to come in, rests, and takes to spread. */
const [ARRIVE, REST, SPREAD] = [0.45, 0.15, 0.9]
const DECK_SECONDS = ARRIVE + REST + SPREAD
/** How far each card of the closed deck sticks out behind the one on top of it, as a part of the whole spread. */
const DECK_STEP = 0.008
const FRAMES = 30

const easeInOut = (part: number) => (1 - Math.cos(part * Math.PI)) / 2
const spreadFrames = Array.from({ length: FRAMES + 1 }, (_, frame) => frame / FRAMES)
const times = [0, ...spreadFrames.map((part) => (ARRIVE + REST + part * SPREAD) / DECK_SECONDS)]
times.splice(1, 0, ARRIVE / DECK_SECONDS)

/** The deck moves right and every card travels with it until its own place, where it stays. */
function cardPath({ width, height, positions, poseAt }: Spread, index: number) {
  const poses = spreadFrames.map((part) => poseAt(Math.min(positions[index], easeInOut(part) - index * DECK_STEP)))
  const closed = poses[0]
  const path = [{ ...closed, x: closed.x - width * 1.4 }, closed, ...poses]
  return {
    x: path.map(({ x }) => `${(x / width) * 100}%`),
    y: path.map(({ y }) => `${(y / height) * 100}%`),
    rotate: path.map(({ tilt }) => tilt),
  }
}

export function DirectorScene({ story, director }: { story: Story; director: Director }) {
  const movies = director.movieIds.map(story.movie)
  const spread = directorSpread(movies.length)

  return (
    <SceneFrame kicker="One name kept coming back" headline={director.name} isVariable>
      <Box sx={{ position: 'relative', width: u(spread.width), height: u(spread.height * 1.05) }}>
        {spread.positions.map((_, index) => {
          const path = cardPath(spread, index)
          return (
            <MotionBox
              key={movies[index].id}
              initial={{ x: path.x[0], y: path.y[0], rotate: path.rotate[0] }}
              animate={path}
              transition={{
                delay: DECK_DELAY,
                duration: DECK_SECONDS,
                times,
                ease: ['easeOut', ...times.slice(2).map(() => 'linear' as const)],
              }}
              style={{ zIndex: spread.positions.length - index }}
              sx={{ position: 'absolute', inset: 0, bottom: 'auto' }}
            >
              <Poster movie={movies[index]} width={spread.width} />
            </MotionBox>
          )
        })}
      </Box>
      {/* In front of the shadows of the cards. */}
      <Box sx={{ position: 'relative', zIndex: spread.positions.length + 1 }}>
        <Reveal delay={DECK_DELAY + DECK_SECONDS} sx={{ fontSize: u(6), fontWeight: 700, color: story.me.color }}>
          {movies.length} films
        </Reveal>
        <Reveal delay={DECK_DELAY + DECK_SECONDS + 0.4} sx={{ mt: u(1), fontSize: u(4.6) }}>
          And your favorite was
          <br />
          <strong>{movies[0].title}</strong>
        </Reveal>
      </Box>
    </SceneFrame>
  )
}
