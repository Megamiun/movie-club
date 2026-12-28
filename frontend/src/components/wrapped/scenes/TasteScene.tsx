import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { contrastTextColor } from '../../../utils/color'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

type Taste = NonNullable<WrappedStats['taste']>

export function TasteScene({ story, taste }: { story: Story; taste: Taste }) {
  const max = Math.max(...taste.genres.map((genre) => genre.count))
  const signature = taste.signatureGenre ?? taste.genres[0]

  return (
    <SceneFrame kicker="Nobody in the club picks this like you do" headline={signature.label} headlineSize={17}>
      <Reveal delay={0.8} sx={{ fontSize: u(4.8), fontWeight: 600 }}>
        {signature.count} of the {taste.pickCount} films you picked
      </Reveal>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: u(2),
          maxWidth: u(86),
        }}
      >
        {taste.genres.map((genre, index) => {
          const size = 16 + 16 * Math.sqrt(genre.count / max)
          const isSignature = genre.label === signature.label
          return (
            <MotionBox
              key={genre.label}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 1 + index * 0.13, type: 'spring', stiffness: 170, damping: 11 }}
              sx={{
                width: u(size),
                height: u(size),
                borderRadius: '50%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1.15,
                fontWeight: 700,
                fontSize: u(3.2),
                bgcolor: isSignature ? story.me.color : 'rgba(255, 255, 255, 0.16)',
                color: isSignature ? contrastTextColor(story.me.color) : '#fff',
              }}
            >
              <Box sx={{ fontSize: u(size * 0.26) }}>{genre.count}</Box>
              {genre.label === 'Science Fiction' ? 'Sci-Fi' : genre.label}
            </MotionBox>
          )
        })}
      </Box>
      {taste.lovedGenre && taste.leastLovedGenre && (
        <Reveal delay={2.8} sx={{ fontSize: u(4.6), textWrap: 'balance' }}>
          Whoever picks, you rate <strong>{taste.lovedGenre}</strong> highest and{' '}
          <strong>{taste.leastLovedGenre}</strong> lowest
        </Reveal>
      )}
    </SceneFrame>
  )
}
