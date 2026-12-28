import { Box } from '@mui/material'
import { motion } from 'motion/react'
import { MOOD_HEIGHT, MOOD_WIDTH, moodLine, type Moods } from '../moodLine'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import { SOFT } from '../sharePen'
import type { Story, StoryMovie } from '../story'
import { STREAK, streakRows } from '../posterGrid'
import { monthName, u } from '../units'

const STREAK_DELAY = 2.8
const STREAK_POUR = 2

export interface MoodStreak {
  lead: string
  text: string
  movies: StoryMovie[]
}

export function MoodsScene({ story, moods, streak }: { story: Story; moods: Moods; streak?: MoodStreak }) {
  const { points, path, best, worst } = moodLine(moods)

  return (
    <SceneFrame
      kicker="Your highs and lows at the movies"
      headlineSize={9.5}
      headline={
        <Box sx={{ display: 'flex', width: u(86), overflowWrap: 'normal' }}>
          {[
            { month: worst.month, label: 'Unhappiest', color: SOFT },
            { month: best.month, label: 'Happiest', color: story.me.color },
          ].map(({ month, label, color }) => (
            <Box key={label} sx={{ flex: 1 }}>
              <Box sx={{ color }}>{monthName(month)}</Box>
              <Box
                sx={{
                  mt: u(1),
                  typography: 'body1',
                  textTransform: 'none',
                  fontSize: u(4.4),
                  fontWeight: 600,
                  opacity: 0.8,
                }}
              >
                {label}
              </Box>
            </Box>
          ))}
        </Box>
      }
    >
      <Box sx={{ width: '100%' }}>
        <Box
          component="svg"
          viewBox={`0 0 ${MOOD_WIDTH} ${MOOD_HEIGHT}`}
          sx={{ width: '100%', display: 'block', overflow: 'visible' }}
          aria-hidden
        >
          <motion.path
            d={path}
            fill="none"
            stroke={story.me.color}
            strokeWidth={1.6}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ delay: 0.7, duration: 2, ease: 'easeInOut' }}
          />
          {points.map((point) => (
            <motion.circle
              key={point.month}
              cx={point.x}
              cy={point.y}
              r={point === best ? 3.4 : point === worst ? 2.4 : 1.3}
              fill={point === worst ? '#fff' : story.me.color}
              stroke="#fff"
              strokeWidth={point === best ? 1 : 0}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 + (point.month / 12) * 2 }}
            />
          ))}
        </Box>
        <Box sx={{ display: 'flex', fontSize: u(3.4), fontWeight: 600, mt: u(1) }} aria-hidden>
          {Array.from({ length: 12 }, (_, index) => (
            <Box key={index} sx={{ flex: 1, opacity: index + 1 === best.month || index + 1 === worst.month ? 1 : 0.5 }}>
              {monthName(index + 1)[0]}
            </Box>
          ))}
        </Box>
      </Box>
      {streak && <Streak streak={streak} />}
    </SceneFrame>
  )
}

function Streak({ streak }: { streak: MoodStreak }) {
  const { rows, posterWidth } = streakRows(streak.movies)
  const step = Math.min(0.15, STREAK_POUR / streak.movies.length)

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(STREAK.gap) }}>
      <Reveal delay={STREAK_DELAY} sx={{ fontSize: u(4), mb: u(1.5) }}>
        {streak.lead}
        <Box sx={{ fontSize: u(5.4), fontWeight: 800 }}>{streak.text}</Box>
      </Reveal>
      {rows.map((row, index) => (
        <Box key={row[0].id} sx={{ display: 'flex', gap: u(STREAK.gap) }}>
          {row.map((movie, column) => (
            <MotionBox
              key={movie.id}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                delay: STREAK_DELAY + 0.3 + (rows.slice(0, index).flat().length + column) * step,
                type: 'spring',
                stiffness: 260,
                damping: 18,
              }}
            >
              <Poster
                movie={movie}
                width={posterWidth}
                sx={{
                  borderRadius: u(posterWidth / 11),
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
                  p: u(0.4),
                  fontSize: u(posterWidth / 6),
                  overflow: 'hidden',
                  ...(movie.posterUrl && { p: 0 }),
                }}
              />
            </MotionBox>
          ))}
        </Box>
      ))}
    </Box>
  )
}
