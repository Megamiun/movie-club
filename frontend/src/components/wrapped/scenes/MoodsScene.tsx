import { Box } from '@mui/material'
import { motion } from 'motion/react'
import type { WrappedStats } from '../../../api/types'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { monthName, u } from '../units'

const WIDTH = 100
const HEIGHT = 46

type Moods = NonNullable<WrappedStats['moods']>

export function MoodsScene({ story, moods }: { story: Story; moods: Moods }) {
  const scores = moods.months.map((mood) => mood.averageScore)
  const low = Math.min(...scores)
  const spread = Math.max(...scores) - low || 1
  const points = moods.months.map((mood) => ({
    ...mood,
    x: ((mood.month - 0.5) / 12) * WIDTH,
    y: HEIGHT - 5 - ((mood.averageScore - low) / spread) * (HEIGHT - 10),
  }))
  const best = points.reduce((a, b) => (b.averageScore > a.averageScore ? b : a))
  const worst = points.reduce((a, b) => (b.averageScore < a.averageScore ? b : a))
  const line = points
    .map((point, index) => {
      if (index === 0) return `M${point.x},${point.y}`
      const before = points[index - 1]
      const middle = (before.x + point.x) / 2
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join(' ')
  const streakStart = moods.streakStartId && story.movie(moods.streakStartId)
  const streakEnd = moods.streakEndId && story.movie(moods.streakEndId)

  return (
    <SceneFrame kicker="Your happiest month at the movies" headline={monthName(best.month)}>
      <Box sx={{ width: '100%' }}>
        <Box
          component="svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          sx={{ width: '100%', display: 'block', overflow: 'visible' }}
          aria-hidden
        >
          <motion.path
            d={line}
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
        {worst !== best && (
          <Reveal delay={2.8} sx={{ mt: u(3), fontSize: u(4.4), opacity: 0.85 }}>
            {monthName(worst.month)} was the hardest to please
          </Reveal>
        )}
      </Box>
      {moods.likedStreak >= 3 && streakStart && streakEnd && (
        <MotionBox
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.4, type: 'spring', damping: 18 }}
          sx={{ display: 'flex', alignItems: 'center', gap: u(3.5) }}
        >
          <Poster movie={streakStart} width={19} />
          <Box sx={{ fontSize: u(4.2), fontWeight: 600, width: u(34), textWrap: 'balance' }}>
            Longest winning streak: {moods.likedStreak} films you liked in a row
          </Box>
          <Poster movie={streakEnd} width={19} />
        </MotionBox>
      )}
    </SceneFrame>
  )
}
