import { Box } from '@mui/material'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, posterAt, u } from '../units'

const PILE = [-14, 9, -5, 13, -9, 4, -2]

export function TimeScene({ story }: { story: Story }) {
  const { totals, posterUrls } = story.stats
  const pile = PILE.map((rotate, index) => ({ rotate, url: posterUrls[index * 3] })).filter(({ url }) => url)
  const more = totals.previousMovieCount === undefined ? 0 : totals.movieCount - totals.previousMovieCount

  return (
    <SceneFrame
      kicker="This year you watched"
      headlineSize={26}
      headline={
        <>
          <CountUp to={totals.movieCount} delay={0.5} /> films
        </>
      }
    >
      <Box sx={{ position: 'relative', width: u(40), height: u(60) }} aria-hidden>
        {pile.map(({ rotate, url }, index) => (
          <MotionBox
            key={url}
            initial={{ y: '-260%', rotate: rotate * 4, opacity: 0 }}
            animate={{ y: '0%', rotate, opacity: 1 }}
            transition={{ delay: 0.6 + index * 0.16, type: 'spring', stiffness: 130, damping: 17 }}
            sx={{ position: 'absolute', inset: 0 }}
          >
            <Box
              component="img"
              src={posterAt(url, 342)}
              alt=""
              draggable={false}
              sx={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: u(1.8),
                boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              }}
            />
          </MotionBox>
        ))}
      </Box>
      <Box>
        <Reveal delay={2} sx={{ fontFamily: DISPLAY_FONT, fontSize: u(11), lineHeight: 1.15 }}>
          <CountUp to={Math.floor(totals.runtimeMinutes / 60)} delay={2} /> HOURS
        </Reveal>
        <Reveal delay={2.4} sx={{ fontSize: u(4.8), fontWeight: 600 }}>
          {(totals.runtimeMinutes / 1440).toFixed(1)} days without a break
        </Reveal>
        {more !== 0 && (
          <Reveal delay={3} sx={{ mt: u(3), fontSize: u(4.4), color: story.me.color, fontWeight: 700 }}>
            {Math.abs(more)} {more > 0 ? 'more' : 'fewer'} than in {story.year - 1}
          </Reveal>
        )}
      </Box>
    </SceneFrame>
  )
}
