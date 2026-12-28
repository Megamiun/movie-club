import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

type Era = NonNullable<WrappedStats['era']>

export function EraScene({ story, era }: { story: Story; era: Era }) {
  const max = Math.max(...era.decades.map((decade) => decade.count))
  const oldest = story.movie(era.oldestMovieId)
  const newest = story.movie(era.newestMovieId)

  return (
    <SceneFrame
      kicker="Set the time machine. Your average pick is from"
      headline={<CountUp from={story.year} to={era.averageYear} delay={0.5} duration={2} />}
      headlineSize={32}
    >
      <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center', gap: u(2.5) }}>
        {era.decades.map((decade, index) => (
          <Box key={decade.label} sx={{ flex: 1, maxWidth: u(13), fontSize: u(3.6), fontWeight: 600 }}>
            <Box sx={{ height: u(30), display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
              {decade.count}
              <MotionBox
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: 1.6 + index * 0.1, type: 'spring', stiffness: 110, damping: 14 }}
                sx={{
                  height: `${(decade.count / max) * 78}%`,
                  transformOrigin: 'bottom',
                  borderRadius: u(1.2),
                  bgcolor: decade.count === max ? story.me.color : 'rgba(255, 255, 255, 0.35)',
                }}
              />
            </Box>
            &apos;{decade.label.slice(2)}s
          </Box>
        ))}
      </Box>
      {oldest.id !== newest.id && (
        <Box sx={{ display: 'flex', gap: u(8) }}>
          {[
            { movie: oldest, label: 'Oldest pick' },
            { movie: newest, label: 'Newest pick' },
          ].map(({ movie, label }, index) => (
            <Reveal
              key={label}
              delay={2.6 + index * 0.3}
              sx={{ width: u(34), display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: u(3.6) }}
            >
              <Poster movie={movie} width={27} sx={{ mb: u(2) }} />
              {label}
              <strong>{movie.year}</strong>
            </Reveal>
          ))}
        </Box>
      )}
    </SceneFrame>
  )
}
