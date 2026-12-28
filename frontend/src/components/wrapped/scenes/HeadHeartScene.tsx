import { Box } from '@mui/material'
import type { WrappedOwnRating } from '../../../api/types'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { RatingBadge } from '../RatingBadge'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

const HALVES = [
  { clipPath: 'inset(0 50% 0 0)', x: '-9%', rotate: -4 },
  { clipPath: 'inset(0 0 0 50%)', x: '9%', rotate: 4 },
]

export function HeadHeartScene({ story, own, headline }: { story: Story; own: WrappedOwnRating; headline: string }) {
  const movie = story.movie(own.movieId)

  return (
    <SceneFrame kicker={movie.title} headline={headline}>
      <Box sx={{ position: 'relative', width: u(54), height: u(81) }}>
        {HALVES.map(({ clipPath, x, rotate }, index) => (
          <MotionBox
            key={index}
            initial={{ x: '0%', rotate: 0 }}
            animate={{ x, rotate }}
            transition={{ delay: 1.2, type: 'spring', stiffness: 140, damping: 10 }}
            sx={{ position: 'absolute', inset: 0, clipPath }}
          >
            <Poster movie={movie} width={54} />
          </MotionBox>
        ))}
      </Box>
      <Box sx={{ display: 'flex', width: '100%', fontSize: u(4.4), fontWeight: 600 }}>
        {[
          { label: 'Your head said', option: story.option(own.rating.qualityOptionId) },
          { label: 'Your heart said', option: story.option(own.rating.sentimentOptionId) },
        ].map(({ label, option }, index) => (
          <Reveal key={label} delay={1.7 + index * 0.5} sx={{ flex: 1 }}>
            <Box sx={{ mb: u(2) }}>{label}</Box>
            <RatingBadge option={option} />
          </Reveal>
        ))}
      </Box>
    </SceneFrame>
  )
}
