import { Box } from '@mui/material'
import { motion } from 'motion/react'
import { MOOD_HEIGHT, MOOD_WIDTH, moodLine, type Moods } from '../moodLine'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { SceneFrame } from '../SceneFrame'
import type { Story, StoryMovie } from '../story'
import { monthName, u } from '../units'

export interface MoodStreak {
  lead: string
  text: string
  start: StoryMovie
  end: StoryMovie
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
            { month: best.month, label: 'Happiest', color: '#fff' },
            { month: worst.month, label: 'Unhappiest', color: story.me.color },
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
              r={point === best || point === worst ? 2.6 : 1.3}
              fill={point === best ? '#fff' : story.me.color}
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
      {streak && (
        <MotionBox
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.4, type: 'spring', damping: 18 }}
          sx={{ display: 'flex', alignItems: 'center', gap: u(3.5) }}
        >
          <Poster movie={streak.start} width={19} />
          <Box sx={{ fontSize: u(4), width: u(36), textWrap: 'balance' }}>
            {streak.lead}
            <Box sx={{ fontSize: u(5), fontWeight: 800 }}>{streak.text}</Box>
          </Box>
          <Poster movie={streak.end} width={19} />
        </MotionBox>
      )}
    </SceneFrame>
  )
}
