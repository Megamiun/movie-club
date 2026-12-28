import { Box } from '@mui/material'
import { motion } from 'motion/react'
import type { WrappedStats } from '../../../api/types'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

const MAX_LINES = 13

type Quote = NonNullable<WrappedStats['quote']>

export function QuoteScene({ story, quote }: { story: Story; quote: Quote }) {
  const movie = story.movie(quote.movieId)
  const words = quote.text.split(/\s+/)
  const size = quote.text.length < 80 ? 7.5 : quote.text.length < 180 ? 5.8 : 4.8
  const wordDelay = Math.min(0.12, 4 / words.length)

  return (
    <SceneFrame
      kicker={
        quote.commentCount > 1 ? `You left ${quote.commentCount} comments. The longest one:` : 'In your own words'
      }
    >
      <Box sx={{ width: '100%' }}>
        <Reveal
          delay={0.4}
          sx={{ fontFamily: DISPLAY_FONT, fontSize: u(30), lineHeight: 0.8, height: u(14), color: story.me.color }}
        >
          “
        </Reveal>
        <Box
          sx={{
            fontSize: u(size),
            fontWeight: 600,
            lineHeight: 1.35,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: MAX_LINES,
          }}
        >
          {words.map((word, index) => (
            <motion.span
              key={index}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 + index * wordDelay, duration: 0.3 }}
            >
              {word}{' '}
            </motion.span>
          ))}
        </Box>
      </Box>
      <Reveal delay={1} sx={{ display: 'flex', alignItems: 'center', gap: u(4), textAlign: 'left', fontSize: u(4.6) }}>
        <Poster movie={movie} width={20} />
        <Box>
          <strong>{movie.title}</strong>
          <Box sx={{ opacity: 0.8 }}>{movie.year}</Box>
        </Box>
      </Reveal>
    </SceneFrame>
  )
}
