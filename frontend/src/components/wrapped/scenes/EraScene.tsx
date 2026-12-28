import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { stopLabel, stopY, TIMELINE, timelineHeight } from '../eraTimeline'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

const START = 1
const TRAVEL = 2.4

type Era = NonNullable<WrappedStats['era']>

/** Travels down the member's picks by release year, a quarter of them at a time. */
export function EraScene({ story, era }: { story: Story; era: Era }) {
  const movies = era.milestoneIds.map(story.movie)
  const last = Math.max(1, movies.length - 1)
  const height = timelineHeight(movies.length)
  const middle = movies[Math.floor(movies.length / 2)]

  return (
    <SceneFrame
      kicker="Set the time machine. Your average pick is from"
      headline={<CountUp from={story.year} to={era.averageYear} delay={0.5} duration={2} />}
      headlineSize={24}
    >
      <Box sx={{ position: 'relative', width: '100%', height: u(height) }}>
        <MotionBox
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: START, duration: TRAVEL, ease: 'linear' }}
          sx={{
            position: 'absolute',
            left: `calc(50% - ${u(0.5)})`,
            top: u(stopY(0)),
            width: u(1),
            height: u(stopY(movies.length - 1) - stopY(0)),
            borderRadius: 99,
            bgcolor: 'rgba(255, 255, 255, 0.4)',
            transformOrigin: 'top',
          }}
        />
        {movies.map((movie, index) => {
          const side = index % 2 === 0 ? 'right' : 'left'
          const delay = START + (index / last) * TRAVEL
          return (
            <Box key={movie.id} sx={{ position: 'absolute', left: 0, right: 0, top: u(stopY(index)), height: 0 }}>
              <MotionBox
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay, type: 'spring', stiffness: 200, damping: 12 }}
                sx={{
                  position: 'absolute',
                  left: `calc(50% - ${u(1.6)})`,
                  top: u(-1.6),
                  width: u(3.2),
                  height: u(3.2),
                  borderRadius: '50%',
                  bgcolor: '#fff',
                }}
              />
              <MotionBox
                initial={{ opacity: 0, x: side === 'right' ? '-30%' : '30%' }}
                animate={{ opacity: 1, x: '0%' }}
                transition={{ delay, type: 'spring', stiffness: 130, damping: 15 }}
                sx={{
                  position: 'absolute',
                  [side]: `calc(50% + ${u(TIMELINE.offset)})`,
                  top: u(-TIMELINE.posterHeight / 2),
                  height: u(TIMELINE.posterHeight),
                  display: 'flex',
                  flexDirection: side === 'right' ? 'row-reverse' : 'row',
                  alignItems: 'center',
                  gap: u(TIMELINE.textGap),
                }}
              >
                <Poster movie={movie} width={TIMELINE.posterWidth} />
                <Box sx={{ width: u(TIMELINE.textWidth), textAlign: side }}>
                  <Box sx={{ fontFamily: DISPLAY_FONT, fontSize: u(7.2), lineHeight: 1.1 }}>{movie.year}</Box>
                  <Box sx={{ fontSize: u(3.2), fontWeight: 600, lineHeight: 1.25, opacity: 0.8 }}>
                    {stopLabel(index, movies.length)}
                  </Box>
                </Box>
              </MotionBox>
            </Box>
          )
        })}
      </Box>
      {movies.length > 2 && (
        <Reveal delay={START + TRAVEL + 0.4} sx={{ fontSize: u(4.6) }}>
          Half of your picks are from
          <br />
          <strong>{middle.year} or later</strong>
        </Reveal>
      )}
    </SceneFrame>
  )
}
