import { Box } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import type { CSSProperties } from 'react'
import { CountUp } from '../CountUp'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, posterAt, u } from '../units'

const START = 0.6
const FALL = 0.45
const MAX_POUR = 4.5
const TILTS = [-9, 6, -4, 11, -7, 3, -12, 8]

const drop = keyframes`
  from { transform: translateY(-260%) rotate(var(--from)); opacity: 0; }
  40% { opacity: 1; }
  to { transform: translateY(0) rotate(var(--to)); opacity: 1; }
`

/** How long the year's posters take to fall, one after the other. */
const pourSeconds = (count: number) => Math.min(MAX_POUR, count * 0.16)

export function TimeScene({ story }: { story: Story }) {
  const { posterUrls } = story
  const { totals } = story.stats
  const pour = pourSeconds(posterUrls.length)
  const landed = START + pour + FALL
  /** Keeps both counters in step with the falling posters. */
  const counting = { delay: START + FALL / 2, duration: pour, ease: 'linear' as const }
  const more = totals.previousMovieCount === undefined ? 0 : totals.movieCount - totals.previousMovieCount

  return (
    <SceneFrame
      kicker="This year you watched"
      headlineSize={totals.movieCount > 99 ? 20 : 24}
      headline={
        <Box component="span" sx={{ whiteSpace: 'nowrap', textShadow: '0 2px 24px rgba(0, 0, 0, 0.7)' }}>
          <CountUp to={totals.movieCount} {...counting} /> films
        </Box>
      }
    >
      <Box sx={{ position: 'relative', width: u(40), height: u(60) }} aria-hidden>
        {posterUrls.map((url, index) => {
          const tilt = index === posterUrls.length - 1 ? -2 : TILTS[index % TILTS.length]
          return (
            <Box
              key={index}
              component="img"
              src={posterAt(url, posterUrls.length - index <= 3 ? 342 : 185)}
              alt=""
              draggable={false}
              style={
                {
                  '--from': `${tilt * 4}deg`,
                  '--to': `${tilt}deg`,
                  animationDelay: `${START + (index / posterUrls.length) * pour}s`,
                } as CSSProperties
              }
              sx={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: u(1.8),
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
                animation: `${drop} ${FALL}s cubic-bezier(0.3, 0.7, 0.4, 1) both`,
                '@media (prefers-reduced-motion: reduce)': { animation: 'none', transform: 'rotate(var(--to))' },
              }}
            />
          )
        })}
      </Box>
      <Box>
        <Reveal delay={START} sx={{ fontFamily: DISPLAY_FONT, fontSize: u(11), lineHeight: 1.15 }}>
          <CountUp to={Math.floor(totals.runtimeMinutes / 60)} {...counting} /> HOURS
        </Reveal>
        <Reveal delay={landed} sx={{ fontSize: u(4.8), fontWeight: 600 }}>
          {(totals.runtimeMinutes / 1440).toFixed(1)} days without a break
        </Reveal>
        {more !== 0 && (
          <Reveal delay={landed + 0.5} sx={{ mt: u(3), fontSize: u(4.4), color: story.me.color, fontWeight: 700 }}>
            {Math.abs(more)} {more > 0 ? 'more' : 'fewer'} than in {story.year - 1}
          </Reveal>
        )}
      </Box>
    </SceneFrame>
  )
}
