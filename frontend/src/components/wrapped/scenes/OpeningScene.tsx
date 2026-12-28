import { Box } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Portrait } from '../Portrait'
import { Reveal } from '../Reveal'
import type { Story } from '../story'
import { DISPLAY_FONT, posterAt, u } from '../units'

const COLUMNS = 6
const ROWS = 5
const PART_DELAY = 1.3

const scroll = keyframes`
  from { transform: translateY(0); }
  to { transform: translateY(-50%); }
`

function PosterColumn({ urls, reverse }: { urls: string[]; reverse: boolean }) {
  return (
    <Box
      sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        animation: `${scroll} 40s linear infinite ${reverse ? 'reverse' : 'normal'}`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    >
      {[...urls, ...urls].map((url, index) => (
        <Box key={index} sx={{ pb: u(2.5) }}>
          <Box
            component="img"
            src={posterAt(url, 185)}
            alt=""
            draggable={false}
            sx={{ display: 'block', width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', borderRadius: u(1.5) }}
          />
        </Box>
      ))}
    </Box>
  )
}

export function OpeningScene({ story }: { story: Story }) {
  const { posterUrls } = story.stats
  const columns = Array.from({ length: COLUMNS }, (_, column) =>
    Array.from({ length: ROWS }, (_, row) => posterUrls[(column + row * COLUMNS) % posterUrls.length]),
  )
  const half = COLUMNS / 2

  return (
    <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {posterUrls.length > 0 && (
        <Box sx={{ position: 'absolute', inset: '-18%', display: 'flex', transform: 'rotate(-9deg)' }} aria-hidden>
          {[0, 1].map((side) => (
            <MotionBox
              key={side}
              initial={{ x: '0%', opacity: 1 }}
              animate={{ x: side === 0 ? '-58%' : '58%', opacity: 0.4 }}
              transition={{ delay: PART_DELAY, duration: 1.5, ease: [0.7, 0, 0.2, 1] }}
              sx={{ flex: 1, display: 'flex', gap: u(2.5), px: u(1.25) }}
            >
              {columns.slice(side * half, (side + 1) * half).map((urls, index) => (
                <PosterColumn key={index} urls={urls} reverse={index % 2 === 1} />
              ))}
            </MotionBox>
          ))}
        </Box>
      )}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          px: u(8),
        }}
      >
        <MotionBox
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: PART_DELAY + 0.4, type: 'spring', stiffness: 120, damping: 13 }}
        >
          <Portrait person={story.me} size={44} />
        </MotionBox>
        <Reveal delay={PART_DELAY + 0.8} sx={{ mt: u(9), fontSize: u(5.5), fontWeight: 600 }}>
          {story.me.firstName}&apos;s year in {story.clubName}
        </Reveal>
        <Reveal delay={PART_DELAY + 1} sx={{ fontFamily: DISPLAY_FONT, fontSize: u(42), lineHeight: 1.1 }}>
          <CountUp from={story.year - 60} to={story.year} delay={PART_DELAY + 1} duration={1.6} />
        </Reveal>
      </Box>
    </Box>
  )
}
