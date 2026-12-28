import { Box } from '@mui/material'
import { motion } from 'motion/react'
import type { WrappedSplit } from '../../../api/types'
import { MotionBox } from '../MotionBox'
import { Portrait } from '../Portrait'
import { Poster } from '../Poster'
import { RatingBadge } from '../RatingBadge'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

const CRACK = 'M52,-2 L46,18 L57,34 L43,52 L58,70 L44,90 L56,110 L45,130 L55,150 L48,182'

export function DivideScene({
  story,
  split,
  kicker,
  twist,
}: {
  story: Story
  split: WrappedSplit
  kicker: string
  twist?: string
}) {
  const movie = story.movie(split.movieId)
  const sides = [
    { person: story.me, rating: split.ownRating, from: '-160%' },
    { person: story.person(split.companionId), rating: split.companionRating, from: '160%' },
  ]

  return (
    <>
      <Box
        component="svg"
        viewBox="0 0 100 178"
        preserveAspectRatio="none"
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          filter: 'drop-shadow(0 0 6px #fff)',
          maskImage: 'linear-gradient(transparent 22%, #000 32%)',
        }}
        aria-hidden
      >
        <motion.path
          d={CRACK}
          fill="none"
          stroke="#fff"
          strokeWidth={0.9}
          strokeLinejoin="bevel"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 0.8 }}
          transition={{ delay: 1.4, duration: 0.45, ease: 'easeIn' }}
        />
      </Box>
      <SceneFrame kicker={kicker} headline={movie.title} headlineSize={movie.title.length > 22 ? 9 : 14}>
        <MotionBox
          initial={{ scale: 0.7, opacity: 0, rotate: 0 }}
          animate={{ scale: 1, opacity: 1, rotate: [0, 0, -3, 3, -2, 0] }}
          transition={{
            delay: 0.5,
            type: 'spring',
            damping: 16,
            rotate: { type: 'tween', delay: 0.9, duration: 1, times: [0, 0.5, 0.6, 0.75, 0.9, 1] },
          }}
        >
          <Poster movie={movie} width={36} />
        </MotionBox>
        <Box sx={{ display: 'flex', width: '100%', justifyContent: 'space-between' }}>
          {sides.map(({ person, rating, from }, index) => (
            <MotionBox
              key={person.id}
              initial={{ x: from }}
              animate={{ x: '0%' }}
              transition={{ delay: 1.9 + index * 0.5, type: 'spring', stiffness: 110, damping: 14 }}
              sx={{
                width: u(41),
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: u(2),
                fontSize: u(4.2),
                fontWeight: 700,
              }}
            >
              <Portrait person={person} size={21} />
              <Box sx={{ mt: u(1) }}>{person.firstName}</Box>
              <RatingBadge option={story.option(rating.qualityOptionId)} size={3.8} />
              <RatingBadge option={story.option(rating.sentimentOptionId)} size={3.8} />
            </MotionBox>
          ))}
        </Box>
        {twist && (
          <Reveal
            delay={4}
            sx={{
              px: u(4),
              py: u(2),
              borderRadius: u(3),
              bgcolor: 'rgba(12, 10, 20, 0.8)',
              fontSize: u(4.6),
              fontWeight: 700,
              textWrap: 'balance',
            }}
          >
            {twist}
          </Reveal>
        )}
      </SceneFrame>
    </>
  )
}
