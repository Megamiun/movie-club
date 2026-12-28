import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { contrastTextColor } from '../../../utils/color'
import { MotionBox } from '../MotionBox'
import { Portrait } from '../Portrait'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

const SPIN_DELAY = 0.5
const SPIN_SECONDS = 2.6
/** The card is on its last quarter turn by now, so its text is never seen mirrored. */
const REVEAL = SPIN_DELAY + SPIN_SECONDS * 0.72
const CONFETTI_COLORS = ['#ffd166', '#ff5c8a', '#3dd6c6', '#7c5cff', '#ffffff']
const CONFETTI = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2
  const reach = 45 + ((index * 37) % 40)
  return {
    x: Math.cos(angle) * reach,
    y: Math.sin(angle) * reach * 1.3,
    rotate: (index * 83) % 360,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  }
})

type Personality = NonNullable<WrappedStats['personality']>

export function PersonalityScene({
  story,
  personality,
  name,
  description,
}: {
  story: Story
  personality: Personality
  name: string
  description: string
}) {
  const total = personality.high + personality.middle + personality.low
  const { color } = story.me

  return (
    <SceneFrame kicker="All those ratings add up to a type. Yours is">
      <Box sx={{ position: 'relative', perspective: '1200px' }}>
        <Box aria-hidden sx={{ position: 'absolute', top: '50%', left: '50%' }}>
          {CONFETTI.map((piece, index) => (
            <MotionBox
              key={index}
              initial={{ x: '0cqw', y: '0cqw', scale: 0, opacity: 0 }}
              animate={{
                x: `${piece.x}cqw`,
                y: [`0cqw`, `${piece.y}cqw`, `${piece.y + 30}cqw`],
                rotate: piece.rotate * 3,
                scale: 1,
                opacity: [0, 1, 0],
              }}
              transition={{ delay: REVEAL, duration: 2.6, ease: 'easeOut' }}
              sx={{ position: 'absolute', width: u(2), height: u(3.4), bgcolor: piece.color }}
            />
          ))}
        </Box>
        <MotionBox
          initial={{ rotateY: -1080, scale: 0.4, opacity: 0 }}
          animate={{ rotateY: 0, scale: 1, opacity: 1 }}
          transition={{
            delay: SPIN_DELAY,
            duration: SPIN_SECONDS,
            ease: [0.2, 0.6, 0.2, 1],
            opacity: { delay: SPIN_DELAY, duration: 0.2 },
          }}
          sx={{
            position: 'relative',
            width: u(76),
            height: u(112),
            borderRadius: u(5),
            bgcolor: color,
            color: contrastTextColor(color),
          }}
        >
          <MotionBox
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: REVEAL, duration: 0.4 }}
            sx={{
              height: '100%',
              px: u(6),
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: u(3.5),
            }}
          >
            <Box sx={{ borderRadius: '50%', border: `${u(1)} solid`, borderColor: 'currentColor' }}>
              <Portrait person={story.me} size={29} ring={false} />
            </Box>
            <Box
              sx={{
                fontFamily: DISPLAY_FONT,
                fontSize: u(12.5),
                lineHeight: 1.1,
                textTransform: 'uppercase',
                whiteSpace: 'pre-line',
              }}
            >
              {name}
            </Box>
            <Box sx={{ fontSize: u(4.6), fontWeight: 600, textWrap: 'balance' }}>{description}</Box>
            <Box sx={{ display: 'flex', gap: u(6), fontSize: u(3.4), fontWeight: 600 }}>
              {[
                { label: 'liked', count: personality.high },
                { label: 'so-so', count: personality.middle },
                { label: 'disliked', count: personality.low },
              ].map(({ label, count }) => (
                <Box key={label}>
                  <Box sx={{ fontFamily: DISPLAY_FONT, fontSize: u(8), lineHeight: 1.2, fontWeight: 400 }}>
                    {Math.round((count / total) * 100)}%
                  </Box>
                  {label}
                </Box>
              ))}
            </Box>
          </MotionBox>
        </MotionBox>
      </Box>
    </SceneFrame>
  )
}
