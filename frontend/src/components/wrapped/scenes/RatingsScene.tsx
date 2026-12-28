import { Box } from '@mui/material'
import type { OptionCount } from '../../../api/types'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

/** One rating scale: how often each option was used, with the favourite standing out. */
export function RatingsScene({
  story,
  kicker,
  counts,
  favorite,
}: {
  story: Story
  kicker: string
  counts: OptionCount[]
  favorite: OptionCount
}) {
  const total = counts.reduce((sum, item) => sum + item.count, 0)

  return (
    <SceneFrame kicker={kicker} headline={story.option(favorite.optionId)?.label ?? ''} isVariable>
      <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: u(1.5) }}>
        {counts.map(({ optionId, count }, index) => {
          const option = story.option(optionId)
          const isFavorite = optionId === favorite.optionId
          return (
            <Reveal
              key={optionId}
              delay={0.7 + index * 0.12}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: u(2.5),
                height: u(12.5),
                px: u(2),
                borderRadius: u(3),
                bgcolor: isFavorite ? 'rgba(255, 255, 255, 0.16)' : undefined,
                fontSize: u(4.2),
                fontWeight: isFavorite ? 800 : 500,
                textAlign: 'left',
                whiteSpace: 'nowrap',
              }}
            >
              <Box sx={{ width: u(6), fontSize: u(5), textAlign: 'center', flexShrink: 0 }}>{option?.emoji}</Box>
              <Box sx={{ width: u(25), flexShrink: 0, opacity: isFavorite ? 1 : 0.8 }}>{option?.label}</Box>
              <Box sx={{ flex: 1, height: u(6), borderRadius: u(1.5), bgcolor: 'rgba(255, 255, 255, 0.08)' }}>
                <MotionBox
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 1 + index * 0.12, type: 'spring', stiffness: 80, damping: 15 }}
                  sx={{
                    height: '100%',
                    width: `${(count / favorite.count) * 100}%`,
                    minWidth: count > 0 ? u(1.5) : 0,
                    transformOrigin: 'left',
                    borderRadius: 'inherit',
                    bgcolor: option?.color,
                  }}
                />
              </Box>
              <Box
                sx={{
                  width: u(9),
                  flexShrink: 0,
                  textAlign: 'right',
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 400,
                  fontSize: u(isFavorite ? 7 : 5),
                  opacity: isFavorite ? 1 : 0.8,
                }}
              >
                <CountUp to={count} delay={1 + index * 0.12} />
              </Box>
            </Reveal>
          )
        })}
      </Box>
      <Reveal delay={2.4} sx={{ fontSize: u(4.8), fontWeight: 500, textWrap: 'balance' }}>
        That is <strong>{Math.round((favorite.count / total) * 100)}%</strong> of your films
      </Reveal>
    </SceneFrame>
  )
}
