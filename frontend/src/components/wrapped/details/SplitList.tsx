import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { MotionBox } from '../MotionBox'
import type { StoryMovie } from '../story'
import { Hint } from './Hint'
import { MovieLink, Thumb } from './parts'

export const MARKER = 26

export interface SplitSide {
  name: string
  color: string
  /** 0 for the worst rating, 1 for the best. */
  score: number
  /** [MARKER] pixels tall. */
  marker: ReactNode
  verdict: ReactNode
}

export interface SplitRow {
  movie: StoryMovie
  sides: SplitSide[]
  note?: string
  /** The one the slide is about. */
  focus?: boolean
}

/** Each film with its two sides on a line from worst to best, so the distance between them is the split. */
export function SplitList({ rows }: { rows: SplitRow[] }) {
  return (
    <Box
      component="ul"
      sx={{
        m: 0,
        mx: -1.25,
        p: 0,
        listStyle: 'none',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0.5,
      }}
    >
      {rows.map(({ movie, sides, note, focus }) => {
        const [low, high] = [...sides].sort((a, b) => a.score - b.score)
        return (
          <Box
            component="li"
            key={movie.id}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              p: 1.25,
              borderRadius: 2,
              bgcolor: focus ? 'rgba(255, 255, 255, 0.12)' : undefined,
            }}
          >
            <Box sx={{ '@container (max-width: 310px)': { display: 'none' } }}>
              <Thumb movie={movie} width={56} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
              {note && <Box sx={{ fontSize: 12, opacity: 0.65 }}>{note}</Box>}
              <MovieLink movie={movie} />
              <Distance low={low} high={high} />
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 0.5 }}>
                <Verdict side={low} align="flex-start" />
                <Verdict side={high} align="flex-end" />
              </Box>
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

function Distance({ low, high }: { low: SplitSide; high: SplitSide }) {
  const at = (score: number) => `calc(${MARKER / 2}px + (100% - ${MARKER}px) * ${score})`
  return (
    <Box sx={{ position: 'relative', height: MARKER, my: 0.75 }}>
      <Box sx={{ ...lineSx, left: 0, right: 0, bgcolor: 'rgba(255, 255, 255, 0.16)' }} />
      <MotionBox
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 0.8, duration: 0.6, ease: 'easeOut' }}
        sx={{
          ...lineSx,
          left: at(low.score),
          width: `calc((100% - ${MARKER}px) * ${high.score - low.score})`,
          background: `linear-gradient(90deg, ${low.color}, ${high.color})`,
        }}
      />
      {[low, high].map(({ name, score, marker }) => (
        <Box key={name} sx={{ position: 'absolute', left: at(score), transform: 'translateX(-50%)' }}>
          <Hint title={name}>
            <span>{marker}</span>
          </Hint>
        </Box>
      ))}
    </Box>
  )
}

const lineSx = { position: 'absolute', top: '50%', height: 4, mt: '-2px', borderRadius: 99 }

function Verdict({ side, align }: { side: SplitSide; align: 'flex-start' | 'flex-end' }) {
  return (
    <Box
      role="group"
      aria-label={side.name}
      sx={{ display: 'flex', flexDirection: 'column', alignItems: align, gap: 0.5, minWidth: 0 }}
    >
      {side.verdict}
    </Box>
  )
}
