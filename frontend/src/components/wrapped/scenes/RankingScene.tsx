import { Box } from '@mui/material'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story, StoryMovie } from '../story'
import { DISPLAY_FONT, u } from '../units'

const STEP = 0.7

export interface RankingEntry {
  position: number
  movie: StoryMovie
}

/** Counts up to the first entry, which gets the spotlight. */
export function RankingScene({ story, kicker, entries }: { story: Story; kicker: string; entries: RankingEntry[] }) {
  const [{ movie: star, position }, ...others] = entries
  const starDelay = 0.8 + others.length * STEP

  return (
    <SceneFrame kicker={kicker}>
      <MotionBox
        initial={{ scale: 0, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ delay: starDelay, type: 'spring', stiffness: 110, damping: 11 }}
        sx={{ position: 'relative' }}
      >
        <Poster movie={star} width={46} sx={{ boxShadow: `0 0 ${u(16)} ${story.me.color}` }} />
        <Box
          sx={{
            position: 'absolute',
            top: u(-6),
            left: u(-8),
            width: u(17),
            height: u(17),
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            bgcolor: story.me.color,
            color: '#15111f',
            fontFamily: DISPLAY_FONT,
            fontSize: u(position > 99 ? 6 : position > 9 ? 8 : 10),
          }}
        >
          {position}
        </Box>
      </MotionBox>
      <Reveal
        delay={starDelay + 0.3}
        sx={{
          fontFamily: DISPLAY_FONT,
          fontSize: u(star.title.length > 22 ? 7 : 10),
          lineHeight: 1.15,
          textTransform: 'uppercase',
        }}
      >
        {star.title}
      </Reveal>
      <Box sx={{ display: 'flex', gap: u(3), mb: u(8) }}>
        {others.map((entry, index) => (
          <MotionBox
            key={entry.movie.id}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{
              delay: 0.8 + (others.length - 1 - index) * STEP,
              type: 'spring',
              stiffness: 140,
              damping: 15,
            }}
          >
            <Poster movie={entry.movie} width={18} />
            <Box sx={{ fontFamily: DISPLAY_FONT, fontSize: u(6) }}>{entry.position}</Box>
          </MotionBox>
        ))}
      </Box>
    </SceneFrame>
  )
}
